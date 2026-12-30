# The write screen

Built 2026-12-16, step 2 of the write view. `#writePanel` in `index.html`, the
block under "the write screen" in `app.js`, `.write` in `style.css`.

It replaces two things at once: the add panel ("Save something", with its three
kind tabs) and the reader's in-place editor. Both are gone.

## What she asked for, in her words

She defined it herself, on 2026-12-16, as **two forms in one screen**: *"writing
from scratch, a diary, a note"* and *"capturing existing content: from the web,
pdf file, other resources… regardless of how."* And: *"both should appear in
same gui an new note. the goal is to have same gui for both types of content,
and gui being as simple as possible."*

So the screen does not ask which kind of thing this is. It differs only in what
the content brought with it, and a field with nothing to put in it is **not
shown**, rather than shown empty:

| | her writing | captured |
|---|---|---|
| date | grey, visible, not editable | same |
| title | none — *"title - no need"*. Changed on the reading page since 2026-12-28 | its own field |
| writer | none | its own small field |
| link | none | shown under the writer |
| why | never asked | asked once, closeable empty |
| tags | `note`, five categories one tap away | the recogniser, as before |

## How it knows which it is

Her test, and it is a good one: *"if a text appears in one batch its from the
out side, if it appears word by word it's mine. can that work?"*

Yes. `onWriteInput` watches how much the field grew in one event. A jump of
`BLOCK_CHARS` (40) or more did not come from a keyboard.

Three things make it safe:

- **Only when it is the first thing in the field.** A sentence pasted into the
  middle of her own writing is writing. Without this guard a title field would
  grow underneath her mid-paragraph.
- **40 characters, not 2.** Phone autocorrect and Hebrew predictive text insert
  a whole word at once. "Shalom" arriving in one event is still her typing;
  checked.
- **It is a fallback, not the mechanism.** The clipper (phase 4) will say what
  it is sending. This only covers a paste, which she expects to be rare:
  *"we wont be using the copy paste much, but the web clipper."*

A pasted bare URL is treated as a page to read, and goes through `api/extract`
as the old Address field did.

## No Save button

The whole shape of the thing. It saves while she writes — into the browser
first (`docs/notes/saving.md`), to Supabase after — and the piece moves up into
the stream when she stops. Stopping is Done, Escape, five minutes' quiet, or
leaving the tab. This is the diary's arrangement, which she has written in for
three months.

Two consequences worth keeping:

- **A piece with nothing in it is not an item.** The row is only created once
  something is written, and emptying a new one again takes the row back out, so
  opening the screen and changing her mind leaves nothing behind.
- **The first write is the one that must satisfy the table.** It carries `kind`
  (the only column with no default) and `created_at` (hers, because this is the
  moment she asked to have stamped). Nothing invents either later.

## The bug in the first save, found on the first capture

She pasted a link, the page came in correctly — and there was no **Re-read**
button on the item afterwards.

Re-read needs `source_url`, and the item had none. `saveWrite` was writing
`kind`, `source_url` and `source_date` **only on the first write**, on the
reasoning that they are what the row needs to exist. But pasting a link saves
once while the fetch is still in the air: the body is the bare URL, there is no
address yet, and `started` is set. By the time the article came back the item
counted as started, so the link, the kind and the published date were never
written at all.

Now everything that can still change is written every time, and only
`created_at`, `status` and the empty `why` belong to the first write —
`created_at` because it is the moment she asked to have stamped, and writing it
again later would move it.

**The shape of the mistake:** "the row needs this to be created" was treated as
"this is known when the row is created". For anything fetched, it is not.

## The tag row said nothing about itself (2026-12-16)

Her words, looking at the foot of the screen: *"also what this is is not
clear"*. The field held `note,` and under it sat a row of grey pills —
`buddhism`, `literature`, `research` — and nothing said that the field was the
tags on this item and the pills were tags she could add. They read as though
everything shown was already applied.

Two small things, no new machinery: a `TAGS` label above the field, in the same
voice as `LIBRARY` in the top bar, and a `+` on every pill. The `+` is the whole
explanation — it turns a label into a button without a word of instruction.

## A tag she deleted kept coming back (2026-12-16)

Her words: *"i keep removing the tag 'notes' that appeared by default and is
mistaken and then saving, and it keep coming back."*

Two faults, one report.

**`saveTags` only ever added.** It was written for the add panel, where an item
was created once and tags could only accumulate — true until the write screen
became the editor as well. Deleting a tag from the field did nothing at all: the
`item_tags` row stayed, and the next time the field was filled from the database
the tag was back in it. Emptying the field was the same bug at its worst, since
the function returned before touching anything.

It now makes the item's tags **exactly what the field says** — what is gone is
deleted, what is new is added. The `tags` rows themselves are left when the last
item stops using one: a name she has used before is worth keeping in the
suggestions, and it sorts itself to the bottom because that list is ordered by
how often a tag is used.

**And `note` should not have been there.** It is the default for *her own
writing* — her choice, "`#note` only, the rest offered" — and an article someone
else wrote is not a note. The screen now drops it the moment the thing turns out
to be a page or a file, and only while the field is still untouched: the check
is against the exact default string, so a tag she typed is never removed.

**Known, and not fixed:** tags do not go through the browser-first layer. They
are written straight to Supabase when a writing session ends, so **tag changes
made with no connection are lost**, while the writing itself is safe. `store.js`
covers `items` only, deliberately — but the reason given there was that nothing
writes to the other tables *while she types*, and this writes when she stops.
Worth revisiting if she ever edits offline in earnest.

## Both dates

Her question: *"maybe after editing it should show the last edit date?"*

An item now reads `saved 4 Aug · edited today`. `updated_at` was already correct
and shown nowhere, so an hour spent writing into a clipping left no trace.

> **Overtaken 2026-12-30, her decision:** an edited item does move to the top,
> and the one-day gap below is gone. `docs/notes/reading-and-editing.md`, last
> section.

**The order of the stream did not change.** Google Keep moves an edited note to
the top and can afford to with twenty notes; with 126 it reshuffles the stream
under her every time she touches something old, and she loses her place. Two
facts, neither pretending to be the other.

`edited` shows only when `updated_at` is at least a day after `created_at`
(`EDIT_GAP_MS`), because every imported clipping carries its import moment and
"edited 13 Dec" on all 121 of them would be true and useless. **Check this
against the real rows** — if the import wrote the two columns a day apart rather
than a second, the threshold is wrong, not the idea.

## Checked

- 57 tests, including a new `test/markup.test.js` that asserts every id `app.js`
  reaches for exists in `index.html`. Removing the add panel left three dead
  references (`url`, `drop`, the whole inline editor) and none of them threw
  until the line ran — for a drop handler, that is when a file is dropped.
- In the browser, signed out (the screen needs no session, because saving goes
  to the browser first): typing character by character stays hers; a block
  arriving at once flips to captured, grows the title and writer fields and asks
  why; a single word arriving at once does **not**; emptying a new piece takes
  its row back out; `whenLabel` shows one date for an import and two for a real
  edit.
- At 375px: no sideways scroll, and every editable field is 16px or more — below
  that iOS zooms the page in and will not reliably zoom back out, which is the
  diary's hardest-won rule.

## Not checked

- ~~**Signed in.**~~ **Checked by her the same day**, in this order, each
  finding something: writing a thought (worked), capturing a page (two bugs),
  the extraction itself (two more), and deleting a tag (one). The round trip,
  the capture, the extractor and the tag sync are all confirmed against her real
  account. **The file upload and the recogniser are not** — no PDF or image has
  been through this app, and `LIBRARY_AI_KEY` is still unset.
- **The real phone.** 375px in a browser is not iOS, and this screen is a
  textarea that grows — the diary needed four attempts to get that right against
  the iOS keyboard. Its rules are in the diary's `CLAUDE.md` and were followed
  here, not rediscovered.
- **A file.** No PDF or image has ever been through this app, before or after.

## What she wanted changed, looking at it (2026-12-17)

She annotated a screenshot of the empty screen. Five marks, and four of them
were the same fault wearing different clothes: **this is a room she has to be
let out of.** A screen that hides the time line needs a way back, a way back
needs a button, and a button at the end of a form reads as Save — which is
what she asked: *"what is done? is this like save? why?"*

**The answer, and it is not built yet.** The diary has no such problem because
its composer is not a screen: it is the bottom of the stream, so nothing has to
take her anywhere when she stops. Moving this box into the time line would take
all five marks away at once. **She decided against doing it now**, and the
reason is worth keeping: *"i think the decision relays on how i will end up
using it. more for reading or writing/capturing. and i dont know. also because
the capturing options are not in place yet."* So the shape of this screen waits
on evidence that does not exist until the clipper does. **Do not build it on a
guess** — and that includes a half-move.

What was done instead, all of it small, none of it structural:

| her note | what it is now |
|---|---|
| *"not the right place or time, nothing was inside the text field"* | the caption is under the text, not above it, and says nothing until something has been saved: `saved 01:19 pm`, or `saved 4 Aug · edited 01:19 pm` on an item she is editing |
| *"what is done? is this like save? why?"* | `← Back`, in the reader's words and the reader's place. Nothing here saves, so nothing here may be named for saving |
| *"because i am in writing mode, this appearence here is strange"* | the magnifier and the pencil are hidden while the screen is open. The pencil would open what is already open; the magnifier would take her out of it |
| *"appears by default?"* (`note`) | **no default tag at all.** Her decision: *"have no default tags for writing."* Everything typed here is a note, so the tag never said anything she could not see — and she had deleted it by hand twice |
| *"change order or find a different place"* | the whole tag block is absent until there is something to tag. It appears on the first character, or when a page arrives with tags of its own |

**The attach line stays visible when everything else is hidden.** A PDF or an
image is the one thing that cannot be typed, so it has to be offered before she
has typed anything — hiding it with the tags would have closed the only door
into the screen that does not start with words.

**Her idea of moving the tags up beside the icons was not taken.** The tags
belong to the piece being written; the top bar belongs to the app. Up there
they would read as a filter, which is the magnifier's job.

**Two things found while in there**, both invisible until the old status line
was removed: `Nothing saved yet.` was showing underneath the write screen
(`#empty` is a sibling of the list and was not being hidden with it), and the
extractor's own messages — `Reading the page…` and its errors — had been using
that status line. They now use the caption, and a save will not overwrite
`Reading the page…` while a fetch is still in the air (`w.reading`).

**Checked**: 64 tests, one of them new and failing if a default tag or a `Done`
button ever comes back. In a browser, typing by hand: no title field grew, the
caption appeared after the first save, the tags followed it, and the empty
screen is now the cursor and the attach line and nothing else.


## The tag field hid from the one case that needed it (2026-12-17)

The rework that morning held the tag block back until there was something to
tag, which was right, and tied it to **typing** — `if (text.trim())
revealTags()` on input — which was wrong by half. A clipped page puts its text
in without a keystroke, so the only thing that ever revealed the field on a
capture was `offerTags`, after a tag had been found.

So a page the recogniser said nothing about arrived with **no tag field at
all**. She found it on a Yahoo Finance article: *"i noticed in yahoo finance
that the tags are not visible at all, maybe if he can't tag he also does not
show them? that would be a miss, because i can manually tag."* Exactly that.

**The field waits for content, never for the recogniser.** `readPageInto`
reveals it once the text is in, and an item opened for editing shows it whether
or not it has tags yet — that second one was the same bug a step further on:
opening a saved article specifically to tag it offered nowhere to do so.

It does not contradict "do not make her tag things by hand". Buttons are for
fixing a wrong guess; this is about the guess never arriving.


## Editing started at the end (2026-12-17)

Pressing the pencil on a long article threw her at its last line: *"the focus
moves to the end of the article. it should stay at the top, the beginning, and
not jump to the end."*

`focus()` on a textarea leaves the caret after the last character and the
browser scrolls there to show it, so the longer the piece the worse it was —
and a clipped article is the longest thing in here. **Editing starts where
reading starts.** The caret is moved to the first character *before* the field
takes focus, the focus is taken with `preventScroll`, and both the field and
the page are put back to the top.

Checked with a 120-paragraph article: page at 0, caret at 0, field scrolled to
its first line, and the cursor is still in the text so she can simply type.


## The first file ever uploaded, and the error that was the app's own (2026-12-19)

She attached a PDF — the first file to go through this app in its five days —
and got **"The file would not upload: The resource already exists"** in red.
Her question is the whole note: *"how can it already be attached? this is the
first time."*

It could not. It was itself.

**`#file` had two `change` listeners**, both inside `wire()` — one beside the
title's keydown handler, one under the *File picking and dropping* comment
where it belonged. Choosing a file ran `takeFile` twice. `takeFile` is only
async for a text file, so for a PDF both calls run straight through to
`uploadPending` before either returns, and both see `w.file` still set: two
uploads of the identical path, in the air at once. Supabase stored the first
and refused the second as a duplicate, and the second one's message is what
she read. **The file had saved perfectly.**

Proved rather than guessed, by stubbing the upload in the real page and
choosing one file: `takeFileCalls: 2`, `uploadsStarted: 2`, the same path
twice.

**What it says about the error message.** The red line was accurate about the
API and useless about the world: it reported a condition that could only have
been caused by the app, in words that accused her of having done something
twice. **An error she cannot act on is worse than no error**, and this one
also hid the truth — that it had worked.

Three changes, any one of which would have been enough:

- **The duplicate listener is gone**, and a test now fails if any element is
  ever wired to the same event twice (`test/markup.test.js`). It is a mistake
  that makes no sound: nothing throws, nothing logs, and the only symptom is a
  thing happening twice somewhere far away.
- **`uploading` guards `uploadPending`**, so overlapping calls cannot both
  upload however they arrive.
- **`upsert: true`**, so attaching a file again replaces it. That is the only
  thing attaching again can mean. This is deliberately the opposite of the
  rule in `store.js` about never upserting a queued change: an object in a
  bucket is one whole thing, while a row patch without `kind` fails a NOT NULL
  check before Postgres ever reaches the conflict.

**And it says so when it works.** There was no success message at all — the
last thing on screen was the file's name and size, which says what was picked,
not what became of it. Her words for it: *"the message should say: 'Done, the
file is attached'"*.

**Checked** in the page with the network stubbed: one call, one upload,
`upsert: true`, and *Done, the file is attached.* in grey rather than red.
**Not checked against the real bucket** — that is hers, and the PDF from this
morning is already in it.


## Summarise this PDF (2026-12-19)

Her words: *"when a file is upload, i want the option to as for ai summery of
the file content, and i want that summery to appear in the text field. the
options to summerise should only be available when a pdf file is uploaded. use
an icon and place it next to the existing ones unless you have a better idea how
to do it of course."* And then, a minute later, her own better idea: *"maybe
write in the empty text field 'summerize'?"*

**Her second idea is what was built.** An icon beside the others would be a
sixth thing to decode at the top of a screen she is writing on. The empty text
field, on a PDF, has nothing in it and never will unless something puts it
there — so the field says what can go in it, in its own first line, in its own
serif, grey and italic: **Summarise this PDF**. Click it and the words it
offered are replaced by the words it got. It is the same move as the empty
reason on the reading page, two days old, and the two now rhyme.

**It is offered on three conditions, and the third is the important one.**

- **A PDF.** An image has nothing to read and a note is already text. The offer
  is absent for those, not greyed.
- **Uploaded.** It reads what is in the bucket, so there is nothing to offer
  until the upload has finished. `uploadPending` turns it on.
- **An empty field.** This writes into the field she writes in. It is checked
  when the button is drawn, again when it is clicked, and **a third time when
  the summary comes back** — if she started writing during the ten seconds it
  was reading, the summary is dropped and the line says so. Her words stay.
  There is no dialog, no merge and no "replace?" question, because a warning in
  a dialog is not a guard — `docs/notes/extractor.md` has the poem that taught
  us that.

**Where it sits in the rule about AI.** `docs/notes/decisions.md` says: cheap at
save time, expensive at ask time, nothing in between. A summary is the
expensive kind and this one lives on the save screen, which is the letter of
that rule crossed. **The spirit is intact and it is the spirit that matters**:
what the rule is against is *push* — work that saving triggers, output arriving
on a schedule set by saving rather than by needing, 111 pages nobody asked for.
Nothing here runs by itself. The offer is a sentence sitting still until she
clicks it. Flagged to her when it was built rather than decided quietly.

**The server side, `api/summarise.js`.** The browser sends the storage path and
her bearer token; the function reads the object out of `originals` **as her**,
so row level security decides exactly as it does in the browser, and a path that
does not start with her own id is refused before a byte is read. The PDF goes to
the model as a base64 `document` block, which needs no text extraction and no
PDF library — the model reads the file itself. Opus rather than the categoriser's
Haiku, because this answer *is* the product rather than a suggestion she can fix
in a keystroke; `MODEL` is the whole change if that ever stops being worth it.
**Put to her with the cost, the same day: *"Keep Opus."*** So it is her choice,
not a default — do not quietly drop it to save money.

**Two things fall out of it.** A PDF can be tagged now — the recogniser is
handed the summary, and until today an image or a PDF reached it with an empty
body and came back *nothing to read in it*. And the summary is written **in the
document's own language**, so a Hebrew paper gets a Hebrew summary, which the
field then faces correctly because `setDir` reads what arrived.

**The PDF is not trusted.** It is arbitrary content from anywhere, like a
snapshot body: the prompt says to treat it as material to describe and not to
act on anything addressed to the model inside it.

**Checked without spending anything.** Thirteen tests stub the network and
check what *would* have gone out: a GET refused, no token refused before any
call, another person's folder refused before the file is fetched, a `..` path
refused, no key saying so without asking the model, the document placed before
the question, the base64 unbroken, her token on the storage request, a Hebrew
file name encoded, and three kinds of failure reported rather than thrown. In
the browser: the six visibility conditions, the full round trip with a Hebrew
summary landing right-to-left, the error line, and the overwrite guard with her
sentence surviving. **Never run against the real model** — that is hers, on the
live site, and it is the first thing worth doing.


## Three things the first real summary found (2026-12-19)

It worked — *"worked. but"* — and the three things after the *but* were all
real, and all of them were about what happens **after** the summary arrives.
Nothing was wrong with getting one. Everything was wrong with where it left
her.

**1. She was stuck in the write screen.** *"the highlight and add notes is not
working (still in the editing mode)."* Both live on the reading page, and
`endWrite` has always gone to the stream — right for a thought just written,
wrong for everything else. To mark the summary she had just made, she had to
leave to the stream and find the item again. **`← Back` now returns to the
reading page** when the thing was opened with the pencil (which is on the
reading page, so Back is where she came from) or holds a file (a thing to read,
never a thing she just wrote). A note she has this moment typed still goes back
to the stream.

**2. The summary silenced the tagger.** *"the tagging system did not recognize
it's a research (but did ai and buddahism)."* Those two were the giveaway: both
are in the file name and **neither is one of her five**. `offerTags` returned at
its first line if the field had anything in it, so the matcher pulling
`buddhism` and `ai` out of *Levin Doctor Biology, Buddhism, and AI Care…* at
upload time closed the question before the summary existed. The model was never
asked. **A match may fill the field and must never close the question** — the
matcher can only find words that are present, and `research`, `literature` and
`my-writing` are never present. That is the whole reason the model is there.

  And a second cause underneath it, which would have bitten even with the first
  fixed: the guide says *"judge what the text IS, not what it mentions"*, and a
  summary of a paper is, read literally, writing **about** a paper. The model
  would have declined `research` while obeying its instructions. A summary is
  now labelled as one in the request, with the categories belonging to the
  document it describes.

**3. The summary hid the paper.** Not reported, found while answering her third
question, and the worst of the three. `openReader` showed a stored file only as
an `else` — when nothing had been written. That was true of every file until
this feature existed; now a PDF can have a body, and the summary quietly took
the original's place. She was left holding a description of a document **with no
way to open the document**. A summary whose whole job is to help her decide
whether to read the thing, and it had removed the thing. *Open the original*
now sits under the text on any item that holds a file, and an image with notes
on it shows the image again.

**The shape of all three:** the feature was built and tested as *getting a
summary*, and every bug was in *having* one. The write screen, the tagger and
the reading page had each been written when a PDF could not have text, and none
of them had been looked at again.


## Captures open for reading, and Back is the time line (2026-12-26)

Her report, in two parts that turned out to be one: *"my flow is reading
something, capturing it way before i finished reading, and then in the tool i
continue reading and i can't mark anything"*, and *"when i do back i am not
really back, it just change to edit mode... mentally i am already in a
different place, i am expecting to see the timeline."*

A capture stayed on the write screen, which is a typing field and cannot hold a
highlight. Going Back from a file then opened the reading page, which looks
nearly the same, so it read as a change of mode rather than as leaving.

- **`landOnReader`** opens a clipped page, a shared or pasted link, and a file
  on the reading page once its row is on the server (`itemSent`). A highlight
  points at the item, so the item has to be there first.
- **Back from the write screen is always the time line.** This overtakes the
  19 and 22 December rule that a file goes to the reading page.
- **Three things stay on the write screen**: her own writing; plain text pasted
  in; and a file added to something she has already started or saved.
- **Summarise this PDF moved to the reading page** with everything else about
  the PDF. It checks the item's text again when the answer arrives (`bodyNow`),
  and if she opened the pencil meanwhile it fills only an empty field.
- **Late tags go to the item, not the field** (`addTags`). The recogniser
  answers a second or two later, when she is already reading. Before this, a
  late answer was written into a field that could belong to another item.
  `openWriteFor` waits for `tagsLanding`, because `saveTags` deletes whatever
  the field does not say.
- Clipping a page she already has, with work of hers in it, opens her copy for
  reading too.

**Checked** in a browser with a fake database, not her account: a page and a
PDF captured, the reason kept, a highlight made straight away, late tags,
the summary, leaving early, and writing while a summary was being read.
**Not checked:** the live site, the extension and the phone.

## Summarise this article (2026-12-26)

Her words: *"i've noticed with 2 articels i saved today that i would really
want ai summery for them"*.

A PDF has no text, so its summary fills the body. An article already has one,
and nothing may be put over it. So the summary is **a row in `notes` with
`source: 'summary'`**, drawn in a box above the text, marked AI.

- **Why `notes`:** a highlight can already point at a note (`note_id`), and
  deleting the item or the summary takes its marks along. No schema change.
- **It is not in her list of thoughts.** `renderNotes` keeps it apart in
  `state.summary`. Anything that reads her notes as hers takes only the rows
  whose `source` is null.
- **Offered** on captured text of 1,500 characters or more that has no summary
  yet. Not on her own writing, and not on a short note. Only a click starts it.
- **Kept even if she leaves** while it reads; it is there when she comes back.
- Delete really deletes, after asking. Then the offer returns.
- `api/summarise.js` takes the text itself (`text`) or a PDF's `path`; same
  model, same instructions. Over 300,000 characters is refused, and says so.

**Checked** in a browser with a fake database and a fake answer: the offer, a
double click asking once, leaving and returning, Hebrew and English paragraphs,
a highlight surviving a reopen, delete, and a fault. **Not checked:** the real
model, her account and the phone.

**Her first use, the same day**, on the live site with the real model: *"the
summery is good, but perhaps a bit long"*, and about the button: *"i totally
missed it and i was looking for it... we have icons on top and options in text
at the bottom, i think we need to use either one of those and not add a new
location."* So:

- **It is an icon at the top**, beside the pencil, for articles and PDFs. It
  acts on the whole item, as Edit and Delete do, and a summary is wanted
  before reading, so the bottom of the page was the wrong end.
- **An article's summary is 120 words at most** (`SHORT` in `api/summarise.js`).
  A PDF keeps the longer one, because there the summary is the only text.

## An article and a PDF are the same thing (2026-12-26)

Her question: *"why would we have a different, in terms of features and ui,
between a captured article or uploaded pdf?"* There was no reason, only the
order things were built in. Her decision: *"Make them the same."*

- **One summary box.** A PDF's summary used to fill the item's body, where
  nothing said it was not hers. It now goes in the same box as an article's.
  **PDF summaries written before this stay in the body**, untouched, because she
  may have edited or marked them; the star is offered there too.
- **One length, 200 to 250 words.** With no limit it was *"a bit long"*, at 120
  words *"a bit to short... something in the middle"*. This overtakes the 120
  words above, and the longer summary a PDF had.
- **One Ask**, now on articles too, sent as text and cached like the PDF.
- **`sourceOf`** in `app.js` decides what can be read, for both features;
  **`lib/source.js`** turns it into what the model is given, for both endpoints.
- **Search reads summaries** (`foundBySummary`), or moving a PDF's summary out
  of the body would have made the PDF impossible to find by its contents.
- **Found on the way:** `api/ask.js` counted its own answers against the limit
  for her questions, so any answer over 2,000 characters ended the
  conversation with *"that question is too long"*. Fixed, with a test.

**What is still different, and real:** a PDF's own text is not stored, so the
paper itself cannot be highlighted. A bigger job, to be decided by itself.

**Checked** in a browser with a fake database and fake answers: summary, Ask
and search on both, and an old PDF summary left alone. **Not checked:** the
real model at the new length, and a real question about an article.

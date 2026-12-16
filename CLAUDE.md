# Library — working notes

Notes for Claude (and for me) on how this is built and why.
Short by design — the README is the user-facing doc, `docs/spec.md` is the plan,
this is the decisions.

## What it is

**What this product is, agreed with her 2026-12-16. Read these five before
proposing anything.**

1. **The library is a new product.** Three days old. Not a continuation of the
   vault, not a front end for it.
2. **It will not replace the [[diary]] — at least not now.** She has said she
   will not decide anything about the diary until the library is worth using on
   its own. Design nothing that assumes they converge.
3. **It is Google Keep with the content kept, and with writing and editing on
   top — not bookmarks.** Her correction, same day: *"not bookmarks, more like
   google keep with the options to add text and edits."* A bookmark is a pointer
   you follow somewhere else; here **the thing itself lives in the library and
   is hers to write into and change.** That is why a page is stored as a
   snapshot rather than a link, why Edit exists, and why nothing may overwrite
   what she has written. It also settles the shape of the next work: half of
   this product is writing, so the write view is the product, not a nicety.
4. **The import is finished. Only her clippings are kept.** The AI's pages, the
   wiki links and the connections derived from them are deleted outright —
   `docs/ai-pages-delete.sql`. Nothing about them comes back.
5. **Hebrew and English must both work properly**, in the same item, line by
   line. Not a feature; a condition of the thing working at all.


A place to save web pages, PDFs, images and thoughts, each with the reason it was
saved. Replaces bookmarks, Google Keep and an Obsidian vault.

Live: https://library-beta-beryl.vercel.app
Repo: https://github.com/LirazAxelrad100/library (public)
Supabase: the **diary's** project, `adytbgjgsncylyxzonmk` — same account, same
password. There is no separate login for the library.

## What is true right now (2026-12-16, end of day)

**Much of this file below is a record of how things got here, and some of its
numbers are history. These are the live ones.**

| | |
|---|---|
| Items | **126** — her 121 clippings and the 5 she has saved through the app |
| Hidden (`deleted = true`) | 3, all her own doing |
| Connections | **0.** All 1,051 came from the AI's pages and went with them |
| Tags | **8** that survived, plus her five standing categories in `app.js` |
| Highlights | 1 |
| Tests | **42**, passing |
| Views | One stream, and a search page with two chips: Everything · Archived |
| AI in the app | One call: `api/categorise.js` at save time. Nothing else |

**Gone, and not coming back:** the vault importer, the Cards view, the tab bar,
the month-jump strip, the WIKI AI tab, the *Only mine* and *AI notes* chips,
*Re-read all pages*, the AI's 111 pages and every connection derived from them.

**Never tested, still:** the phone (375px in a browser is not iOS), file upload
(no PDF or image has ever been through it), and the model path of
`api/categorise.js` (it needs `LIBRARY_AI_KEY` in Vercel).

## Status — 2026-12-16 (evening)

**The AI's 111 pages are deleted, for good.** Her decision: *"the importing part
is done. we only need to keep the clippings. not the wiki links, not the ai
pages, not the ai connections. delete them."* Run by her with
`docs/ai-pages-delete.sql`; step 4 reported **items 126, hidden 3, tags 8,
links 0, highlights 1**. 237 − 111 = 126, which is her **121 clippings plus the
5 saved through the app**. `links 0` confirms what the import notes claimed:
every one of the 1,051 connections came from the AI's pages. Tags fell from 215
to **8**, because the rest only ever labelled an AI page.

**`docs/ai-notes-out.sql` is gone** — it soft-deleted those rows and offered to
restore them, and there is nothing left to restore. `isAiNote` and the filtering
behind it stay in `app.js`, now permanently false; they cost nothing and the
tag could in principle return if the AI ever writes here again.

**What is left in the library is only hers**: her clippings, and what she has
saved since. **This is the state the write view is built on.**

### Recognising what a thing is — the direction for the clipper (2026-12-16)

Her words: *"going forward, we want to have a clipper. the clipper should be
able to recognize my writing, a research, a literature text, etc."*

**Why text matching can never do this.** A research paper does not contain the
word "research"; a short story does not say "literature". The existing matcher
finds tags whose words are present, which works for `buddhism` and
`satipatthana` and cannot work for the three categories she cares about most.
That is a limit of the method, not a reason to make her type them.

**Why this is not the clipper's old `rules.json`.** That was ~370 lines of
`if the URL contains X, file it under Y`, and it filed — one folder, decided
before saving. This reads the text and **proposes**: zero, one or several of a
closed set of five, all of them editable, none required, and an untagged item
stays normal.

**Built 2026-12-16, in `api/categorise.js`. The shape:**
- **`my-writing` means she wrote it, not that she typed it here.** Her
  correction: *"my writing is for things i wrote in my blog or website or
  linkedin."* So a note typed into the app is **not** `my-writing`, and that
  mapping was removed from `contextTags`. Her published addresses
  (`lirazaxelrad.substack.com`, `strategyshots.substack.com` — `HER_SITES`)
  settle it with no model call at all; anything else is the model reading the
  byline. **Add to `HER_SITES` when she writes somewhere new.**
- **The other four are a judgement about content**, which is what a small model
  is for — the first few hundred words, a closed set of five, zero or more
  chosen. Cheap, one call at save time.
- **It must never block or slow a save.** If the call fails or is slow the item
  saves untagged, silently. A save that waits on a network round trip is a save
  she stops making.
- **She corrects it, and nothing learns from the correction.** No feedback loop,
  no drift, no model of her that gets quietly wrong.
- **The set stays closed and stays hers.** Five categories she named. Growing
  the list is her decision, never the model's.

**This is the first AI in the library, and it needs a key.** There is none in
the repo today — it would be a Vercel environment variable and a serverless
function, the pattern the spellcheck extension already uses with Haiku. Worth
knowing before it is started: it is the first thing here that costs money per
save.

**Built in the web app's save flow, not in the clipper.** The clipper is
another way into the same save, so the recogniser sits behind the save and
phase 4 inherits it for free.

**How it runs:** `offerTags` does the word matching instantly and asks the model
in parallel without awaiting it. The field is filled before she has finished
reading the preview; a second later the model's answer is **added** to whatever
is there. If she typed in the meantime her words win and nothing is touched.

**The model can only ever return her five.** The reply is filtered against
`CATEGORIES` before anything reaches the field — so a label she never named
cannot arrive by a model's invention, nor by text in the page it just read
telling it what to say. Keep `CATEGORIES` in step with `HER_CATEGORIES` in
`app.js`.

**Checked without a key** (so the failure path is the tested one): no key gives
`{tags: [], asked: false}` and 200, never an error on screen; her Substack gives
`my-writing` with no model call, `www.` and all; someone else's Substack gives
nothing; GET is 405 and a signed-out call 401. **The model path itself is
unverified** — it needs `LIBRARY_AI_KEY` in the library's Vercel project, which
is hers to set. Model `claude-haiku-5-5`, max 100 tokens out, 8 s timeout,
6,000 characters in.

**She has built this twice already** — `expenses/api/scan-receipt.js` suggests a
bucket per receipt line, and the web clipper did its own version. Her words:
*"anthropic key is not an issue. for ai to recognize this should also not be an
issue."* This is the first thing in the library that costs money per save.

### Her five categories, always offered (2026-12-16)

Deleting the AI's pages took the tag vocabulary from 215 to 8, so she named the
ones she actually thinks in: **buddhism, literature, research, my-writing,
work-pm-ai**. They are `HER_CATEGORIES` in `app.js`, shown first in the
suggestion row under the tag field whether or not a tag row exists yet —
tapping one and saving is what creates it. No SQL, no migration.

**Why they are buttons and not matches.** The matcher only suggests a tag whose
words appear in the text, and three of her five cannot work that way:
`research`, `my-writing` and `work-pm-ai` say what a thing is *to her*, and a
piece of research does not contain the word "research". Text matching is blind
to exactly the categories she cares about most.

**That rule was written as "nothing may ever apply these automatically", and it
was wrong — she disagreed the same hour and she is right.** What she wants is
the opposite: *"going forward, we want to have a clipper. the clipper should be
able to recognize my writing, a research, a literature text, etc."*

The comparison to the vault does not hold. The vault's folders were
**compulsory filing** — one place, chosen before anything could be saved. A
category the app proposes and she deletes in a keystroke is not that. Her own
rule for AI here already permits it outright: *"AI at save time does only cheap
things — a title, suggested tags, a clean extraction."* **Recognising what a
text is, is a suggested tag.**

**The buttons stay, but not as the way she tags — as the way she fixes a wrong
guess** (agreed with her the same evening). See "Recognising what a thing is"
below, which is now built.

`contextTags` now offers `my-writing` for a note she wrote herself — it needs
no existing tag row, because she named it. `own-writing` is not renamed onto it:
she said plainly it is a new tag.

Checked by driving the page: an empty field offers her five then her own tags,
`buddhism` listed once though it is in both lists; typing `wri` narrows to
`my-writing`; a tag already in the field stops being offered; tapping appends
correctly and completes a half-typed word. No console errors.

**A correction of hers worth keeping:** she said the vault had no tags, only
folders. The import did turn folder names into tags — but those folders were
mostly where the AI's pages lived, which is why so few survived.

## Status — 2026-12-16 (morning)

**The AI's 111 notes are out.** Run 2026-12-16: **123 showing, 114 hidden**, and
her verdict on the stream afterwards: *"ok, better."* **The controls that
narrowed to them went with them** — the *AI notes* and *Only mine* chips on the
search page and the *AI notes* link in the foot. With nothing carrying the tag,
*Only mine* showed exactly what *Everything* showed and *AI notes* opened an
empty page: three controls answering a question that no longer exists. The
filtering behind them is kept in `visible()`, so putting the rows back puts the
behaviour back; only the buttons are gone. The near-duplicate pairs —
her clipping and the AI's write-up of it, almost the same title, one above the
other — were most of what she had been reading as a bug. They are hidden, not
destroyed at that point. **They were deleted outright the same evening** — see the status above.

**The original decision, kept for the reasoning**, at her word: *"as we are spending a
lot of time on those ai notes, let's drop them, remove them for now, and get
the essence of the product working properly."* The statement is written and
waiting in `docs/ai-notes-out.sql` — **she runs it; it had not been run when
this was written.** (That file is gone now; the rows were deleted for good.) They are hidden (`deleted = true`), not destroyed, and the
same file brings them back. This closes the open question that had been left
for a month of her behaviour to answer; the behaviour answered it in a day.

**Mixed Hebrew and English now take a side per line, everywhere.** See
"Direction, counted not guessed" below.

**The extractor was saving the furniture around an article, not the article.**
She opened a saved talk from buddhism-israel.org and found the site's shopping
cart, its breadcrumbs and a run of links to other talks — and almost none of the
talk. Fixed, with tests, plus a **Re-read** button so the snapshots already in
the table can be taken again. See "The extractor, three bugs" below.
**Committed and pushed** as `0e12668`; the live site serves it once Vercel
deploys. The re-read was run for real and the AI notes are hidden — both
against the shared database, so the live site already shows them.

## Status — 2026-12-15 (evening)

**The home page was redesigned and rebuilt: C2 roomy, the reading page.** See
"The home page, redesigned" below — it is the largest change to how the app
looks since it was built, and it removed a view, the tab bar and the month
jump strip. Her verdict on first sight: *"yay, i like it. not final but good
step forward."* **Committed and pushed** as `cc01f97`; the live site is
serving it.

**Phases 1, 2 and 3 are built and live.** A day's work on top of the import:
the importer removed, highlighting built, the tabs rethought around what the
items actually are, a time line view, and tags that suggest themselves. Each
has its own section below; the short version is that the app is now something
she reads in, not only something that holds things.

What changed on 2026-12-15, in order:

1. The 111 WIKI pages tagged `claude-written` — they are AI-written, and now
   say so.
2. The `why` made readable in the reader; the tag suggestions stopped being the
   first twelve letters of the alphabet.
3. **Import vault removed entirely** — a one-off that had happened, not a
   feature. `api/scan.js`, `lib/vault.js`, `lib/frontmatter.js` and their tests
   went with it.
4. **Highlighting** (phase 3): select text, a tooltip offers *Highlight* or
   *Highlight + note*; clicking a mark shows its note.
5. **The tabs rethought**: Time line · Cards · WIKI AI · Archived, time line
   first and default.
6. **Tags matched from her own vocabulary**, written into the field at save
   time.

## The home page, redesigned (2026-12-15, evening)

Three options were drawn as static mockups and looked at before any code — they
are still in `docs/`, and for a portfolio repo they are worth keeping: A (one
stream, no tabs), B (two tabs), C (a reading page). **She chose C, and B least**,
which is worth remembering: given the choice she goes for the quiet, typographic
version over the one with more controls. The worked-out variants (C1 roomy, C2
with a date gutter, C3 tight) are in `docs/design-option-c.html` and the settled
one in `docs/design-home.html`.

**What the home page is now.** The name small and grey, a magnifier and a
pencil, and then the page. Each entry is the day and weekday in the left
margin, the title in serif, and under it **the reason it was saved, in italic
prose** — the `why` stopped being metadata and became the thing you read down
the page. A hairline with the month on it appears when the month changes. No
borders between entries.

- **White and grey.** The warm beige and brown palette is gone; `--accent` is
  near-black. The highlight yellow is now the only colour in the app, which is
  the point — it is the one thing that should be findable at a glance.
- **The four tabs became four chips on a search page.** Everything · Only mine ·
  AI notes · Archived. They cost nothing while she is not looking for
  something. The tab bar was four permanent buttons answering a question asked
  about once a week. **Two of the four went on 2026-12-16** when the AI notes
  were hidden — see the status above. Everything · Archived is what is left.
- **Search is a page, not a field in the bar.** It opens from the magnifier and
  closes on Escape. It is a page on purpose: *"show me everything I have about
  X"* will one day live here and that answer needs room.
- **The month jump strip is gone.** It stood above the page at all times to
  answer "where am I", which the date in the margin now answers while reading.
- **Archiving is on the entry, on hover.** Hidden on a phone, where archiving
  stays one tap further inside the item.
- **Sign out moved to the foot**, with `Archived` (and `AI notes`, until that
  went on 2026-12-16) — the only
  place in the app where a word is spent on them. Pressing one opens the search
  page already narrowed, so there is one way to narrow the library, not two.
- **The `why` is clamped to three lines.** Roomy, but one long reason cannot run
  away down the page.

**The Cards view was removed, at her word** (*"Keep it gone"*): the renderer,
its styles, and `dateLine()`, which nothing else called. It had never been
chosen over the stream, and C2 has nowhere to put it. In the git history if it
is ever wanted.

**Density: roomy, settled.** C3 (tight, the `why` clamped to one line, ten
entries a screen) was drawn beside it and not chosen. That closes the open
question from this morning. It is still one number in the stylesheet.

~~**AI notes stay in the stream, marked quietly.**~~ **Overtaken the next day:
the notes are deleted.** The plan was a small `AI` under the date and a month of
her behaviour to decide the rest; the behaviour took one day. The mark's own
reasoning still holds for anything else that might ever be marked — her own
saves carry no mark, because the unmarked case is the common one and should cost
no ink.

**An AI icon in the bar was drawn and rejected.** Both meanings were mocked up —
a filter that empties the stream of AI notes, and a button opening them as a
page of their own. She dropped it, which is the better answer: see the decision
below.

### How AI is allowed to work here (2026-12-15) — read this before building any of phase 5

Her words, which are the whole reason the vault failed: *"i am leaning more
towards asking more specific things when i need them… i am just not sure how to
use ai to make my library into a smart second brain. i feel like i still need to
figure that out."*

**The rule, agreed:**

> AI at save time does only cheap things — a title, suggested tags, a clean
> extraction. AI at ask time does the expensive things — summarise, compare,
> connect. **Nothing in between.** No digesting on a schedule, no pages written
> in advance.

The vault was a **push** pipeline: saving triggered work, the work produced a
WIKI page, and the page then sat there needing to be read. Output arrived on a
schedule set by *saving*, not by *needing* — 111 pages answering questions
nobody had asked. Push makes inventory, and inventory makes guilt. What she
wants instead is a **pull** query: *"please check, summarise, analyse and show
me all I have about topic X"*, which costs nothing when idle, is shaped by the
actual question, and cannot go stale.

The sharper reason, worth keeping: **the value of a saved item is not knowable
at save time.** You find out what a thing was worth when you come back for it.
Digesting on save spends effort at the moment you have the least information
about what matters.

**Where the AI will live: the search page, not the home page.** The capability
she described is mostly retrieval, and retrieval already works in both
languages. What is missing is one button on the results page that says *make
something of these*. **The home page stays a reading page and never grows an AI
anything.**

**How to find out the rest, agreed instead of building:** for the next two or
three weeks, every time she wishes the library would do something, she saves it
as a thought tagged `ask`. Ten of those and the feature designs itself out of
real wishes. **Do not design phase 5 from first principles before those exist.**

**One fact, not an argument:** the 1,051 connections came out of the 111 AI
pages' `[[links]]`, so the pages and the link graph were tied together.
**Confirmed when they were deleted — the connection count went to zero**, so
not one of them was between two of her own saves. Phase 5 starts from her
highlights and her writing, not from a link graph.

### Checked, and not checked

- `npm test` — 33 tests, passing at the time (**42 now**). `node --check
  app.js` clean. No console errors on load.
- The layout was drawn against the real `style.css` at desktop and 375px in
  `docs/preview-home.html` — a throwaway harness with made-up rows, kept
  because signing in needs her password and that is hers to type. **Delete it
  whenever.** Two things it caught: the `AI` mark sat beside the weekday
  instead of under it, and the archive button sat on top of the title at 375px.
- **She signed in and looked at the real 232 items and liked it.** Not a
  detailed pass: the search chips against real counts, archiving from an entry,
  and the reader after the palette change have not been gone through one by one.

### The import, as it stands (2026-12-14)

Phases 1 and 2 are built, tested and **run for real**. The vault is in.

**The import, done and checked against the table itself:**

| | |
|---|---|
| Items from the vault | **232** — 111 WIKI pages (`kept`), 121 clippings (`inbox`) |
| Connections from her `[[wiki links]]` | **1,051**, none dangling, none self-referential |
| Tags | **215** after two merges, across 779 items |
| Dates | 2026-08-16 to 2026-11-29 — **none** stamped with today |
| Published dates | 62 items carry one, reaching back to **2019** |
| Empty titles / empty bodies | 0 / 0 |
| The vault itself | unchanged |

Search was then checked through the same function the app uses: `satipatthana`
25 hits, `מיינדפולנס` 22, `jhāna` 8, the phrase `"dependent origination"` 8.
Hebrew and English both work, which is what the `'simple'` text search
configuration was chosen for.

**Also verified:**

- `npm test` — **33 tests**, passing (68 before the importer and its 37 tests
  were removed on 2026-12-15).
- `/api/scan` refuses an unauthenticated call (401), a junk token (401) and a
  request carrying the deployed site's Host header (403), leaking no vault text.
- Phase 1, end to end against the real database, locally.
- All five tables exist with row level security on, confirmed over REST.
- The extractor against all 51 saved pages in her Downloads: 50 clean, 1 empty.
- The live deploy serves every file, `/api/extract` refuses unauthenticated
  calls there, and only the publishable key is shipped.

**Used for real on 2026-12-15.** She saved a web page and wrote a note through
the app, which is what turned up most of the day's work below: the `why` was
unreadable, the tag suggestions were the alphabet, the first tag matcher tagged
a Hebrew note `ai`. All fixed and pushed.

**Still not verified:**

- File upload has never been exercised: no PDF or image has been through it, and
  the `originals` storage bucket has never had anything put in it.
- The phone. The layouts were checked at 375px in a browser, which is not the
  same as iOS — the selection tooltip in particular behaves differently where
  the system draws its own callout over a selection.
- Reading. 232 items are in and almost none have been opened. **This is still
  the point of the next sitting, not more building.**
- The two items she had saved by hand in phase 1 were deleted by her on purpose,
  as tests. They are soft-deleted, so the table holds 234 rows and shows 232.

### 2026-12-15 — the 111 WIKI pages are tagged `claude-written`

She asked whether everything under **Kept** is AI-written. It is: the vault's own
`CLAUDE.md` hands Claude the `wiki/` layer outright (*"You own this layer
entirely"*), and `WIKI/log.md` records every page's ingest. 109 of the 111 carry
the same generated frontmatter and refer to her in the third person. Her writing
is the sources behind them (48 are `source_type: own-writing`, built from her
Substack essays) — the page text is Claude's.

Done in SQL, not in code: one `tags` row, 111 `item_tags`, confirmed at 111 and
visible on the cards. Out again with
`delete from tags where name = 'claude-written';` (it cascades).

~~**Open, and hers to settle: whether those 111 pages are worth keeping at
all.**~~ **Settled 2026-12-16: they are deleted.** Hidden in the morning, gone
in the evening. The tag is what made it cheap, exactly as predicted — both
statements named only `claude-written` and nothing else.

## The extractor, three bugs (2026-12-16)

One real save, three separate causes. All three are in `lib/readable.js` and
each has its own test in `test/extract.test.js`.

**1. A list of other posts out-scores the article.** "More items", "Related
posts", an events widget — each entry is a heading that is nothing but a link
plus a sentence of excerpt, and the excerpt is real prose, so the scorer counted
it and chose a container holding the article *and* the list. `removeCardLists`
now drops any container with three or more cards side by side.

- **Link density is useless here**, which is why it is not used: the
  buddhism-israel block measured **0.10**, as link-light as the article. The
  cards' excerpts drown the links out.
- **Direct children only.** Asking `isCard` about every descendant says yes to
  the wrapper too — its first heading is the first card's heading — and five
  cards then count as one.
- **The guard that stops this emptying an index page**: a list holding more than
  half the page's prose is the page, and is left alone. The BBC front page comes
  out the same before and after.
- It climbs to the wrapper (`listWrapper`) so the heading over the list
  ("פריטים נוספים") goes with it rather than standing over nothing.

**2. `<body class="woocommerce-active …">` removed the whole document.**
WordPress writes its plugin list into the body's class attribute, and the junk
pattern matched it. `isJunk` now refuses to judge `body` and `html` at all. This
is why `woocommerce` is **not** in `JUNK_PATTERN` — `cart`, `basket`, `checkout`
and `widget` are, which is what the cart markup is actually called. The pattern
also matches plurals now, so `breadcrumbs` goes the way `breadcrumb` always did.

**3. A layout wrapper named after a sidebar took the article with it.**
dhammatalks.org wraps every sutta in `<div class="container-with-sidebar">`.
Nothing that contains a `<main>` or `[role=main]` is furniture now (`holdsMain`),
because `<main>` says outright which part of the page is the page.

**Checked against seven real pages**, before and after:

| | before | after |
|---|---|---|
| buddhism-israel.org (hers) | 49 words, a related-posts card | **1,005**, the article |
| dhammatalks.org MN 118 | 4 words | **2,963** |
| en.wikipedia.org | 0 words | **13,584** |
| accesstoinsight.org | 5,334 | 5,334, unchanged |
| producttalk.org | 977 | 977, unchanged |
| bbc.com (an index page) | 2,017 | 2,017, unchanged |

Two of those — Wikipedia and dhammatalks — were silently broken before anyone
noticed, and both are sites she saves from.

## Re-read (2026-12-16)

A **Re-read** button in the reader's top bar fetches the page again and replaces
the stored text. It exists because **the extractor keeps getting better and the
snapshots do not**: a page saved before a fix carries that fix's bug for ever,
and deleting and saving again would throw away the `why`, the tags and the
highlights.

- **Everything except the text is kept.** The title is only taken if the item has
  none, because she may have renamed it herself.
- **It asks first**, because it overwrites words — including her own edits.
- **Highlights survive** by the same anchoring that survives an edit: a mark
  whose sentence is still there is drawn again, one whose passage the new
  extraction dropped stops drawing.
- Offered only where it can work: an item with a `source_url` and no uploaded
  original.
- The reader bar now wraps (`flex-wrap`), because five buttons do not fit 375px
  in one line. Checked at 375 and at desktop.

**Run for real, 2026-12-16**, on the buddhism-israel talk: *"the button is there
and it did clean the page."* One thing cost half an hour first — **the browser
was serving a cached `app.js`, so the button was simply absent** and every
explanation of where to find it was wrong. A hard refresh fixed it. Say that
first next time a newly added control "is not there".

### Re-read is a debugging tool, not a feature (settled 2026-12-16)

Her words, at the end of the day: *"it should not be at all, it's a debugging
tool, as you describe it. we can keep it there for now and focus on new
content, not the one that we imported, as that is missing the point really."*

**So both Re-read buttons stay for now and are on their way out.** They exist
because the extractor was wrong four times in one week and 121 snapshots were
taken with the broken version. That is a repair job, not something a person
should see in a reading app. When the imported pages have been read again and
the extractor has stopped moving, remove them — the single button first.

**And the bigger instruction, which is the one to keep:** *the imported content
is not the product.* The 232 rows are a starting library, not the thing being
built, and a day spent making old clippings pretty is a day not spent on what
happens when she saves something new. **Judge the next piece of work by what it
does for the next save, not for the 232.** Her own next task, named a day
earlier, already says this: the write view — saving and editing should feel
like writing.

### It destroyed her writing, and that is why the bulk button is gone

**Read this before adding anything that rewrites `items.body`.**

She had saved a Tumblr post of Eeva Kilpi's *He Stepped Inside My Door* — the
poem in English and Finnish — and **made it her own**: she wrote the Hebrew
third herself, and she had set the lines the way she wanted them, *"Welcome"*
standing alone. Her `why` said as much: *"שיר בשלוש שפות"*, a poem in three
languages. Re-read all pages fetched the page, found English and Finnish — the
page has no Hebrew on it at all, checked character by character — and replaced
the lot. Her words and her line breaks are gone. There is no history on
`items.body`.

**This is the lesson, and it is bigger than the button.** A saved item is not a
copy of a web page. The moment she writes into it, it is hers, and the app had
no idea — it treated the body as a cache it was free to refresh. **Nothing may
assume the stored text is still the page's.**

**The guard that would have caught it was removed the same morning**, because it
did not work: `updated_at` later than `created_at` was supposed to mean "she has
edited this", and the import had backdated `created_at` on all 232 rows, so it
matched everything and the run found nothing to do. The fix was to drop the
guard and warn in the confirmation. A warning is not a guard.

**What was done about it:**

- **Re-read all pages is removed.** It had one job — the 121 snapshots taken by
  the broken extractor — and it did it. Everything left for it to do was
  overwrite her writing.
- **The single Re-read offers Undo**, in the line under the bar, right after it
  replaces the text. In memory, for that reading only, and it says so: *"only
  until you leave this page."* A flinch after a wrong click, not a history.

**The rule to take from this:** nothing in this app may replace text she may
have written without an immediate way back. The next time that is not enough,
the answer is a `body_previous` column, not a bigger warning.

### Re-read all pages — removed (2026-12-16)

*What it was, kept because the reasoning still applies if a bulk repair is ever
needed again.*

One page at a time is not a product when 121 of them were saved by an extractor
that has since been fixed three times. **Re-read all pages** is in the foot,
beside Archived and AI notes: it walks every saved page that has an address,
reads it again, and says how it went.

- **It does not spare items she has edited, and must not pretend to.** That
  was the first version and it found **nothing to re-read**: the import
  backdated `created_at` to the vault's own date while `updated_at` defaulted
  to `now()`, so all 232 imported items looked edited. Nothing in the schema
  tells her edit from the importer's write. The confirmation says plainly that
  hand-edited text goes too. **Do not reach for `updated_at` as "she touched
  this" again.**
- **Three at a time.** Each is a real fetch of someone else's site through a
  serverless function; 121 at once is rude and times out.
- **Stoppable**, and what is already written stays written. A page that fails is
  counted, not retried — a run that stopped on the first failure would never
  finish.
- Both paths share one `readAgain(url)`, so the single and the bulk can never
  drift apart.

**Not run against the real 121 yet.** Wired, checked in the browser, no console
errors; the run itself is hers.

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

## A date from the wrong part of the page (2026-12-16)

Her screenshot had three dates on one screen and none of them agreed. One was
simply wrong: a talk from 2018 was filed as **written 18 December 2026**, two
days in the future.

`getPublished` fell back to "the first `<time datetime>` anywhere in the
document", and on buddhism-israel.org that is the **upcoming-events widget**.
Others in the same widget reach 2034.

- The `<time>` fallback now looks **only inside the chosen article**
  (`publishedInContent`), never the whole page.
- **A date in the future is not a publication date**, and is refused.
- **An `Event`'s dates are the event's**, so JSON-LD of that type is skipped.
- The two halves run at opposite ends of the extraction and that is forced:
  `clean` removes the `<script>` tags holding the JSON-LD, so the head is read
  **before** cleaning and the `<time>` fallback **after**. A first attempt put
  the whole thing after `clean` and the JSON-LD test failed at once.

**That page now reports no date at all, and that is the right answer.** Its real
date is in prose as `06/02/2018`, which cannot be told from `02/06/2018`.
Nothing here guesses — the clipper's lesson again.

**What is still confusing on screen, and is not a bug:** the margin date is when
a thing *entered the library*, and "written …" is when it was *published*,
shown only when they differ. Both are labelled, deliberately. Some imported
items carry a `source_date` from the vault's own frontmatter that is really the
day she clipped it, so a few will read as written after they were saved. A
re-read does not correct that — **Re-read replaces the text only**, never the
title, author or date. Worth deciding later whether it should.

## Tumblr's likes and reblogs are not the poem (2026-12-16)

Every Tumblr post ends with `<ol class="notes">` — thirty lines of avatars,
*liked this*, *reblogged this from*. It was being saved as part of the poem.

**`notes` is in `JUNK_PATTERN` as the plural, and must stay plural.** Singular
`note` is a footnote: Access to Insight and dhammatalks.org both use it for real
content, and matching it would cut the notes off the end of a sutta. There is a
test holding that line. The poem comes out at 71 words instead of 89, and all
18 of the difference were avatars.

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

- Clearing a reason and tabbing out does **not** make the box vanish under her
  (`showWhy(value, keep)`); it vanishes next time the item is opened.
- There is deliberately no "+ Add a reason". **+ Add a thought** under the text
  is the way back in, and she has said she is not going back to fill in the old
  ones.

## Picking this up again

1. `cd ~/Documents/projects/library && npm run dev` → http://127.0.0.1:4242
   (or just use the live URL; both talk to the same database).
2. Sign in with the **diary's** email and password. If it is forgotten again:
   Chrome's saved passwords under `liraz-diary.vercel.app`, or reset it in
   Supabase → Authentication → Users.
3. `npm test` before and after any change to `lib/` or `api/`.
4. There is no importer any more — see the decision below. `docs/undo-import.sql`
   is kept, because it is still the one statement that takes the 232 imported
   items back out if she decides they are not worth having.

## Key decisions

**Who wrote a page is a tag, not a column.** A `made_by` column, an importer rule
that sets it and a test to protect that rule were planned and dropped: all of
that machinery only pays off if the import keeps running, and it will not.
**The library replaces the vault, it does not mirror it — there are no further
imports** (her words, 2026-12-15: *"there will be no more importing — this
library will replace the wiki which in any case did not serve me well, we don't
need to copy it"*). So the fact lives as the `claude-written` tag, which already
shows on a card, already filters when clicked, and can be renamed or deleted in
the app. **Do not add the column, and do not build anything that assumes another
import.**

**The importer was removed, 2026-12-15**, at her word: *"please remove Import
vault, this is done, not a feature"*, and then the reason behind it — *"i
stopped using the vault some time ago, it did not work for me, i don't like
Obsidian views and such and found no value in the wiki. i am trying again in a
different approach."* Gone: the button, the import panel and its styles, ~253
lines of `app.js`, `api/scan.js`, `lib/vault.js`, `lib/frontmatter.js` and
`test/vault.test.js`. Kept: `docs/undo-import.sql`, and one test rescued into
`test/config.test.js` — the Supabase key may never be written down twice, which
is the bug that cost an hour and has nothing to do with vaults. All of it is in
the git history. **Do not offer to bring it back.**

**It stays a web app. Asked and settled 2026-12-15**, as planning rather than
building. The case *for* a native app is really one argument — the iOS share
sheet, the one thing web cannot do, and capture friction is what kills a
save-anything tool — plus one unknown: whether reading on mobile web actually
annoys her. The case against is several, and the important ones are the reasons
this project has survived where the vault and the clipper did not: no
dependencies and no build step, a change seen a minute after it is written
rather than days after review, one codebase, and a **portfolio that is a link a
recruiter can click** rather than an app they would have to install. It would
also split phase 5, which exists because the diary and the library share one
Supabase.

**What would change it is evidence, not argument.** The phone has never been
tested, not once. Use it there first. If *capture* is the pain, an iOS Shortcut
posting to a save endpoint buys the share sheet with no app and no new stack.
If *reading* is the pain, that is when a native app becomes a real
conversation. Until one of those is true, do not start one.

**Splitting the library into its own Supabase project — asked and settled,
2026-12-16: no, keep it as it is.** She raised it herself (*"i am starting to
think that building this new product in the same project was a mistake, it's
adding so much noise"*), and the argument went back and forth before one fact
closed it, which is not about tidiness:

- **The free plan allows 2 active projects and she has 2** — the `diary`
  project, which the library shares, and `expenses`, which has its own. A third
  means paying or pausing one. *Expenses having its own project is inferred from
  its repo (its own `schema.sql`, its `config.js` the one file not committed),
  not read off the dashboard — confirm it there before relying on it.*

**The cost of moving was never the reason, and the claim that it was is on
record as wrong.** The counts, taken that day: **5 items saved since the library
existed, all 5 with a reason, 1 highlight, 237 rows in all with 114 hidden.** So
the move would have been **six rows** — not the 232 items, 1,051 connections
and 215 tags that were argued against it. Her correction, which is the rule to
keep: *"moving only what is needed, not the wiki, not the connection"* — the
111 AI pages and the links derived from them would simply not have come.

**And the assumption underneath it, which was mine and is wrong: the library is
not going to replace the diary.** Her words: *"i dont want to decide anything
about the diary before bringing this product to a state that adds value to me"*,
and *"if i like the new product — i will start using it as diary as well"* is a
**condition, not a plan**. Nothing is ever migrated backwards either: *"i care
less about the past and more about the future."* **Do not design anything that
assumes the two converge, and do not reopen the database question** until the
library is worth using on its own.

**What the real worry actually needs is an export** — her writing exists in one
hosted database she cannot read without SQL, and there is no way to get it out
of either app. That protects her against every version of this, including a
mistake of ours, and it is an afternoon. A separate project only pretended to.

**And a warning about that count of 5, because it was misread the same day.**
It was offered as evidence that saving costs too much. It is not evidence of
anything. **The library is three days old and not finished**, and those three
days were spent building it, not using it — her correction: *"i did not start
yet to use the library because it's not ready yet, it did not exist 3 days
ago."* The number sized the move and nothing else. **There is no usage data for
this product and there will not be until it is ready**, so do not reason about
her behaviour from these counts. The case for the write view rests on the
comparison with the diary — a composer that asks nothing against a panel that
asks for five things — which is a design argument and needs no numbers.

**Same Supabase project as the diary.** This is the reason the library is hosted
rather than local. The diary's `entries` and the library's `items` sit in one
project under one account, so phase 5 can ask "what did I save the week I wrote
this?" without building a bridge between two databases. Signing in here is
signing in with the diary's account.

**Thinking in Supabase, heavy bytes on disk.** Records, the *why*, the extracted
text and (later) highlights always go to Supabase; they are small. Originals only
go up if under 5 MB. Downloads alone is 294 MB against a free tier of 1 GB, and
one PDF in it is 70 MB. The trade, accepted knowingly: on a phone you see your
notes and highlights but not a large original.

**No manual organisation, anywhere.** Not reduced — removed. Two attempts proved
it: the vault made every save a filing decision and went unused, and the clipper
spent ~370 lines sorting into four folders that were never opened. So the *why*
is the only field ever asked for, tags are suggested and never required, and
organisation is derived (search now, AI links later). **Do not add a folder tree,
and do not make tags compulsory.** That is the whole lesson of this project.

**Snapshots, not links.** A saved page is stored as Markdown. Links rot, and you
cannot highlight a link. The snapshot is also what phase 3 anchors highlights into.

**Highlights will keep their quote, not just a position** (phase 3, in the spec).
Positions break when a document is re-extracted; the quote never does.

**No dependencies, no build step.** Same rule as the clipper. Node 24's built-in
test runner, hand-written HTML parser and Markdown converter.

**The extractor had to be rewritten, not ported.** The clipper's 527 lines are
good but DOM-dependent (`document`, `querySelectorAll`), and a Vercel function has
no DOM. Porting would have meant adding jsdom. So `lib/` is a fresh pure-Node
implementation that **reuses the clipper's junk patterns and content selectors
verbatim** — that tuning is the valuable part. The extension's version is still
the better path for login-walled and JavaScript-built pages, which is phase 4.

**The browser writes to Supabase directly.** RLS decides what may be written, so
no secret key exists anywhere in the repo and there is no server to trust.

### Phase 2 — importing the vault

*History, kept for the reasoning. The importer itself was removed on
2026-12-15 and the files named below (`/api/scan`, `lib/vault.js`,
`lib/frontmatter.js`) no longer exist — only the 232 items it brought in do.*

**Only the vault.** Downloads was surveyed and dropped: 113 files, and roughly a
third of it is passport scans, an ID card, an apartment contract, insurance
forms and a decade of invoices. Her words were "it's full of temp stuff". A
library of things worth keeping is not where identity documents go, and building
a classifier to tell them apart would have rebuilt the clipper's `rules.json` —
the exact ~370 lines this project exists to avoid. The survey is kept in the git
history; do not redo it.

**Ids are derived from the path inside the vault**, so the import is safe to run
twice and can be undone in one statement (`docs/undo-import.sql`). This is not a
nicety. A first run over 260 notes will be wrong about something, and the way
that gets fixed is editing the mapping and running it again. Anything already
imported is left completely alone on a re-run, her later edits included.

**The local server reads, the browser writes.** `/api/scan` hands back JSON and
can do nothing else: no password, no key, no write path. The browser is already
signed in and inserts the rows itself, exactly as it does when she saves a page
by hand. `/api/scan` refuses any request that did not arrive on 127.0.0.1, and
refuses outright when `VERCEL` is set — the file deploys whether or not it does
anything, so the refusal is written down rather than assumed.

**A title comes from the frontmatter, then the body's first heading, then the
filename — in that order, and the heading is guarded.** Most WIKI pages carry no
`title:`, so without the heading 75 of them read as `rob-burbea-freedom-from-\
fear-and-anxiety` instead of "Freedom from Fear and Anxiety — Rob Burbea". But
taking the heading blindly is worse than the filename: some pages open with a
date and some with a bare URL, so `Mindstorms` would have become
`*December 1, 2004*`. Anything that does not read like a title is refused.
A plain filename beats a wrong guess — the clipper's lesson, again.

**`why` is left empty on import, deliberately.** Only 12 of 260 notes record why
they were kept. A clipping's `description:` is the site's own blurb, and writing
that into the one field the whole library is built around would hollow it out.
Blank is honest.

**Her WIKI pages arrive as `kept`, everything else as `inbox`.** She already
decided each WIKI page was worth writing; the clippings have never been reviewed.

*Wrong, corrected 2026-12-15: she had read and tagged the clippings. The split
was really the AI's pages vs her own saves, which is what the tabs now say.*

**Connections are shown in the reader**, grouped as "Links to" and "Linked
from", each one clickable. Until this they were imported and then invisible —
1,051 rows nothing displayed. Following one can reach an item the current
search or tag filter excluded, so `openItem` falls back to fetching by id.

**A card shows when a thing was *written*, not only when it was saved.** 62 of
the 232 carry a published date and those reach back to **2019**, while every
saved date starts in August 2026 when the vault did. Showing only the saved
date made a 2019 essay look like last month's. Both are labelled — "Written
Aug 2, 2025" or "Saved Oct 8, 2026" — because an unlabelled date here would be
a quiet lie about which one it is.

**Her `[[wiki links]]` become rows in `links`** — `made_by: 'me'`, `accepted: true`;
her own connections are not proposals to be judged. 1,051 of them. This matters
more than it looks: phase 5's AI now starts from her own thinking instead of a
blank page.

**A bare `[[link]]` resolves to the WIKI page, not the raw clipping.** 54
basenames appear twice and 44 of those are a WIKI page beside the clipping it
was written from. The vault's own convention settles it — WIKI pages link to
each other by bare name and cite their source by full path
(`Raw: [[raw/Work-PM-AI/…]]`). Without this rule 425 links went unresolved.

**Folder names survive as tags, and only the ones that say something.** `raw`,
`clippings`, `items`, `import` and `hebrew` are containers and are dropped;
`buddhism`, `literature`, `wiki` and the rest are kept. `clippings` as a tag is
dropped for the same reason — every clipping has it.

**Dates come from the vault's own `created:`, not from today**, so the library
lines up with the diary week by week. That is the whole point of sharing a
Supabase project.

**Nothing in the vault is written to.** It is read, and `file_path` records where
each original still is.

**The raw → WIKI two-step is ending; do not build on it.** The vault's method
was: clip into `raw/`, then write a page in `WIKI/` about it. 49 pages carry a
clipping's filename, and in none of those 49 is the text the same — the clipping
is the article, the page is what she made of it. Pairing them in the importer
was built and then **deliberately backed out**, at her word: *"i wont keep this
process, we will create a new one for this — i wont support both."* The 49 pairs
are history, not a workflow. **Ask her what the new process is before building
anything that assumes the old one.** This is the open question for phase 4.

**A card shows the folder it came from, and a tag filters.** Labelling 111 WIKI
pages "Thought" told her nothing, so the line above a title now reads `WIKI` or
`BUDDHISM · DHAMMATALKS.ORG` — provenance, the same job the hostname does for a
clipped page. Nothing groups or filters by it.

**Clicking a tag filters; this is not the folder tree coming back.** She named
her categories — pm, buddhism, literature, research — and the numbers settled
how to reach them:

| | As a folder | As a tag |
|---|---|---|
| buddhism | 48 | **102** |
| pm | 16 | **34** |
| literature | 10 | **23** |

The tag wins every time, because her WIKI pages are *tagged* `buddhism` while
sitting in `WIKI/` — one page per idea, not one folder per subject. A tag says
what something is about; a folder says where it happened to be put. One item
carries several tags, nothing is ever required to have one, and there is no
tree. That is what makes this a filter and not the thing that killed the vault.

**Renaming a tag is also how two become one.** Her vault grew `work-pm` and
`work-pm-ai` for the same subject, so clicking either missed half of it. Rather
than a synonym table guessing which names mean the same thing, renaming one to
the other joins them: if the new name exists the items move onto it, otherwise
it is simply a rename. One action, both jobs. The old tag row is dropped last,
after everything is safely on the new one, and no item ever loses a label.

Done for real, both at her word: `work-pm-ai` → `work-pm` (18 + 16 = 34) and
`thai-forest-tradition` → `thai-forest` (1 + 1 = 2). Nothing lost, nothing
added, 217 tags down to 215.

Five other pairs look similar but are **not** merges and must not be merged
without asking her — `israel` / `israel-gaza-war`, `teaching` /
`teaching-prep`, `facebook` / `facebook-post`, `israel` / `israel-berlin`,
`work` / `work-pm`. Each is a different subject, not two names for one. A
shared prefix is not evidence; that is exactly the guess this project keeps
refusing to make.

## Bugs found while building, and what they taught

Each of these is covered by a test now.

- **Content with no wrapper was invisible.** Two of her own Substack posts came
  back with zero words: the post body sits at the top level, and the only `<div>`
  on the page was a subscribe widget, so the widget won the scoring. Fixed by
  scoring the root and body as candidates too, and by **cleaning before choosing**
  rather than after.
- **`<h1>` is not the title.** An Access to Insight sutta was named "Notes",
  because its only `<h1>` belongs to the footnotes section. `<title>` now comes
  before `<h1>`; `<h1>` stays as the fallback for fragments, which have no
  `<title>`.
- **A JavaScript shell is not an article.** SuttaCentral answers a server-side
  fetch with "unsupported browser" — 39 words of real text, so no word count
  catches it. Now detected by phrase and reported honestly instead of saved.
- **A key written down twice drifted, and the app told a signed-in person to
  sign in.** `api/scan.js` got a publishable key typed from memory rather than
  copied, so Supabase was asked "is this session real?" using a key belonging to
  no project, and answered no. The symptom pointed at the session; the cause was
  a constant. Both endpoints now read `lib/supabase.js`, which reads `config.js`,
  and a test fails if a key is ever written down in `api/` again.
- **A blank `# ` heading reached down and took the next line.** `/^#\s+(.+)$/m`
  — `\s` matches a newline, so a heading with nothing after it matched the line
  below. `[ \t]` instead. Found by a test written for something else.
- **`[hidden]` loses to a class that sets `display`.** `.gate { display: grid }`
  beat the browser's own `[hidden]` rule, so the sign-in overlay would have
  covered the app forever after signing in. `[hidden] { display: none !important }`
  is now in `style.css` — do not remove it, every panel depends on it.

### Found by her, 2026-12-15, on the first real save

The tests cover `lib/` and `api/`; these two are browser code, so they were
checked by driving the page instead — `node --check`, then the four states of
each exercised in a browser and screenshotted.

- **The tag suggestions were the alphabet.** `renderTagHints` took
  `state.tags.slice(0, 12)` from a list ordered by name, and 14 of her 215 tags
  (as they then were)
  begin with "a" — so every suggestion was `agents`, `ai`, `ajahn-…`. She could
  not reach a tag she actually uses. Now typing narrows the row (so all 215 are
  reachable) and an empty field shows the twelve **most used**, counted from
  `item_tags`. Order derived from what she does, nothing to keep tidy. The count
  rides on an embedded aggregate; if that query ever fails the names are fetched
  alone and the row falls back to alphabetical.
- **The `why` lived in a textarea for good.** After saving, the one field this
  library is built around looked exactly like an empty form — three rows tall,
  long reasons scrolling inside it. It is now a `blockquote` with an accent
  border, and a field only after clicking **Edit**; leaving the field puts the
  prose back. Save-as-you-type is untouched. An empty `why` is still shown as a
  field, because there is nothing to read and a click would only be in the way.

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

## The tabs, rethought (2026-12-15)

**Time line · Cards · WIKI AI · Archived**, and the time line is what the app
opens on.

**History — three of those four are gone.** Cards was removed the same evening
(*"Keep it gone"*), the tab bar itself went with the home-page redesign, and
WIKI AI went when the AI's pages were deleted. What is left is one stream, and
Archived as a chip on the search page. The reasoning below is kept because it is
how the question *whose note is this* got answered, and that answer is what
eventually deleted the AI's pages.

The old Inbox / Kept / Everything made no sense once she said what was actually
in them: *"kept are all wiki notes, that is, notes made by AI… the notes I
saved were parked at raw. I am now more interested in the notes I saved and the
connections are secondary."* Inbox held her clippings, Kept held the 111 pages
Claude wrote from them — the split was **whose note is this**, wearing the
labels of a triage queue nobody was running.

- **Time line** and **Cards** hold the same things, drawn differently — her
  saves and the AI's notes together, at her word: *"timeline keeps all, or both
  types."* Cards is the old card grid; Time line is the stream.
- **WIKI AI** is the AI's notes, found by the **`claude-written` tag**, not by a
  column. The tag is the fact; anything the AI writes later carries it by
  itself, so nothing needs sorting.
- **Archived** is the only state she sets by hand, and the only thing `status`
  still decides. The reader's status dropdown is gone, replaced by one
  **Archive / Restore** button: the rest of what it offered was filing.

`state.status` is now `state.view`, because it never was a status. The `status`
column still holds `inbox` / `kept` on old rows; nothing reads them, and
restoring from archived writes `inbox` as plain "not archived".

**A correction worth keeping:** the import notes said the 121 clippings "have
never been reviewed", and that was wrong — she clipped, read and tagged them.
*"old items have no why, but it's not like I am going to go back and add them.
The why is a new feature coming to life in this new tool."* So an empty `why`
on an imported item is not a to-do, and nothing should be built that treats it
as one.

## Time line (2026-12-15)

A fifth tab beside Inbox / Kept / Archived / Everything: everything in one
column, newest first, a row per item that opens in place — the diary's stream,
not a wall of cards. Her words: *"a compact version of an item, data visible +
option to expand (resembling the diary view)."*

**It is a view, not a status.** `visible()` filters by status for the three
real ones and returns everything for `all` and `timeline`. Nothing was added to
the `status` column, and nothing should be.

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

**Edit** in the reader's top bar turns the title into a field and the text into
a textarea. Her words: *"option to edit a note after it's saved, from the full
note view."*

- **What is edited is the stored markdown, not the rendered copy.** A note
  written as a list comes back as a list; nothing is lost in a round trip
  through HTML.
- **Save and Cancel, not save-as-you-type.** The `why` autosaves because it is
  three lines and losing it would be the worst small failure here. A body is
  the whole note, and a stray keystroke in a long snapshot should be something
  she can walk away from — so Cancel is the undo, and leaving with unsaved
  words asks first.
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

## Tags suggested from her own vocabulary (2026-12-15)

When a page is read, or a thought written, the strong matches against her 215
existing tags are **written into the tag field** for her to keep or delete.
Her reason: *"even if I have no time there will be some tags, and adding why is
not mandatory."*

**Her tags are the only training data this needs.** `ajahn-chah`,
`satipatthana`, `thai-forest` either appear in a text or they do not — no AI,
no key, no cost. **If a tag is not already hers it is never suggested**, so
this cannot grow into a classifier. It must not: a rules file here would be the
clipper's ~370 lines coming back as folders by another name.

- Word boundaries are Unicode-aware (`\p{L}`), which is what stops `ai`
  matching inside "said" and `pm` inside "important" — both checked.
- A hyphenated tag also matches its spaced form, since `ajahn-chah` is written
  "Ajahn Chah" in prose.
- The title counts twice; four tags at most; most mentions win, and a longer
  tag breaks a tie (`thai-forest` over `forest`).
- **It never overwrites what she has typed** — the field is filled only when
  empty. Checked.
- `claude-written` is excluded: it is a fact about who wrote a note, not a
  subject.

**Two fixes after the first real use (same day).** She wrote a note in Hebrew
that mentioned "AI" once; it came back tagged `ai` and nothing else — the one
Latin word in it, and wrong about what the note was.

- **One passing mention is not evidence.** A tag of 4 characters or fewer now
  needs 3 mentions, 5–7 needs 2, 8 or more needs 1. A tag in the **title**
  always counts, because that is a decision rather than an accident.
- **A tag can come from what a thing is, not from a word inside it.** Her tags
  contain **no Hebrew at all** (counted), so a Hebrew note can only ever match a
  stray Latin word; a mostly-Hebrew text is offered `hebrew`, if that tag is
  already hers.

  **`own-writing` was the other one and has been removed (2026-12-16).** It was
  offered for anything she typed into the app, and that is not what the category
  means — *"my writing is for things i wrote in my blog or website or
  linkedin."* Authorship is now settled in `api/categorise.js`, by address for
  the sites she publishes on and otherwise by the model.

*Numbers here are from 2026-12-15, when she had 215 tags. She has 8 now; see
"What is true right now" at the top.*

Verified against a slice of her real vocabulary: a ProductTalk evals piece came
back `evals, ai, product-discovery, pm`; a dharma talk `anxiety,
ajahn-sucitto, satipatthana, thai-forest`; a Hebrew note with Latin terms
`satipatthana, buddhism`; and a page about nothing in particular, correctly,
nothing.

## Gotchas that have already cost time

**PostgREST returns 1,000 rows at most unless you ask for a count.** A plain
`select('*')` on `links` came back with exactly 1,000 of the 1,051 rows, which
read as missing data and sent me looking for a bug that was not there. For a
number, use `select('id', { count: 'exact', head: true })`. For the rows
themselves past 1,000, page with `.range()`.

**`search_items` returns at most 500 rows.** With 232 items that ceiling is in
sight. Raising it is a one-line schema change, and the schema is safe to re-run.

**Supabase's `gh` is not on the PATH in Claude's sandbox shell.** A check for
"are these commits on GitHub?" using `gh api` reported NOT FOUND for commits
that were pushed perfectly well. `git ls-remote origin refs/heads/main` asks
GitHub directly and is the check to use.

**zsh globs an unquoted `?` in a URL.** Quote any URL passed to a shell command.

## Running SQL in Supabase — read this before the next schema change

**Every policy now has a `drop policy if exists` before it.** Four did not, so
the file's own claim to be safe to re-run was false — a second run would have
stopped at *policy already exists*. Fixed 2026-12-15. It does mean the dialog
below appears for the whole file.

**Supabase shows a confirmation dialog for anything it reads as destructive**
("Potential issue detected"), and the script does **not** run until you click
"Run query" in it. The word `drop` anywhere is enough to trigger it, including
`drop policy if exists`.

This cost an hour. The schema appeared to run and reported
`Success. No rows returned`, while nothing had been created. Two lessons, both
now built into `schema.sql`:

- **"Success" means "no error", not "it did what you wanted".** A file of only
  comments reports success. So the schema now **ends with a `select`** that lists
  the tables it created — the result is a visible six-row table, which cannot be
  confused with having done nothing.
- **The schema is safe to re-run** (`if not exists`, `drop policy if exists`,
  `create or replace`), so when in doubt, run it again.

## Known rough edges, not yet fixed

- **The delete dialog overstates itself.** It says "This cannot be undone", but
  `delete` sets `deleted = true` and the row stays. It can be undone with one
  update. Either soften the wording or make a second delete really remove it —
  but decide which, because right now the app is harsher than the truth.
- ~~Five tag pairs share a prefix~~, ~~13 dangling `[[links]]`~~, ~~a WIKI page
  labelled "Thought"~~, ~~no way to see all connections at once~~ — **all four
  stopped existing on 2026-12-16** when the AI's pages went. The tags were
  cleared with them, the links are at zero, and there are no WIKI pages left to
  mislabel. The lesson that outlived them: **a shared prefix is not evidence**
  — `israel` and `israel-gaza-war` were never the same subject, and nothing
  should merge tags on a guess.
- **No way to see all highlights at once** either, for the same reason and with
  the same answer: build it after twenty exist, not before.
- **A highlight whose text has changed stops drawing.** By design — the row and
  its note stay — but nothing tells her it has happened. If re-extraction ever
  becomes common, an orphaned highlight needs somewhere to show itself.
- **The thought box is a fixed six rows**, whatever is typed into it. Noticed
  2026-12-15, left alone; it grows with the text if it ever gets annoying.
  **The write view is where this gets fixed properly** — the diary's composer
  is one row that grows, capped at `52dvh`, and that is the shape to copy.
- **The categoriser has never run against the real model.** Every failure path
  is tested and every success path is not. First real save with
  `LIBRARY_AI_KEY` set will be the first time anyone sees what it says.
- **Nothing can be exported.** Her items, reasons and highlights exist only in
  Supabase, and neither this app nor the diary has a way to get them out. Raised
  2026-12-16 and not yet built; it is an afternoon, and it is the only thing
  that protects her writing from any mistake of ours.

## Things to avoid

- **Do not add folders, and do not make tags required.** See above.
- Do not put a secret key in `config.js`. Publishable key only.
- Do not let the list query fetch `body` — a few hundred snapshots is megabytes
  of text that nothing is reading. `CARD_COLUMNS` in `app.js` exists for this.
- The snapshot body is arbitrary content from the open web. It is escaped before
  rendering and link hrefs are checked. Keep it that way.
- **Do not use `dir="auto"` for text that is shown.** It is first-strong, and
  first-strong puts Hebrew lines on the left. `baseDir` / `setDir`. Fields she
  types into are the exception. See above.
- `clean()` must run before `findContent()`, never after.
- **Do not add `woocommerce`, `tribe`, or any plugin name to `JUNK_PATTERN`.**
  WordPress puts them all in the body's class attribute; see the bug above.
- **Do not gate `removeCardLists` on link density.** It was tried; a real
  related-posts block measures 0.10. See above.
- **`lib/frontmatter.js` is not a YAML parser and must not become one.** It
  handles the shapes the vault actually contains, which were counted first.
- **Never write a Supabase URL or key down twice.** `lib/supabase.js` reads them
  out of `config.js`, which is the file the browser loads, so they cannot drift.
  A test enforces it. See the bug below.
- Do not import Downloads. See above.
- See "Gotchas" above before chasing a row count that looks wrong.
- **Do not build anything that rewrites her saved text in bulk.** One did, and
  it destroyed a poem she had written a third of herself. A warning in a dialog
  is not a guard. See "It destroyed her writing" above.
- **Do not argue from how little she has used something unfinished.** Twice in
  one day I read "5 items saved" as evidence about the product; it is evidence
  that the product is three days old. Her words: *"please dont assume useage
  before we finish it."* Arguments come from design, or from the diary, which
  works and which she lives in.
- **Do not turn one of her conditionals into a plan.** *"If I like it I might
  write my diary here"* became an architecture and then an argument against
  something she wanted. A maybe stays a maybe until she decides it.
- **Do not make her tag things by hand.** Offered five buttons to tap, her
  answer was *"no reason for me to do it manually."* Buttons are for fixing a
  wrong guess, never for doing the work.

## Next up

**Read this first: the imported items are not the product.** See "Re-read is a
debugging tool" above. Work on what happens when she saves something new. And
read the five points at the top of this file before proposing anything.

0. **`LIBRARY_AI_KEY` in the library's Vercel project** — hers to set, one
   field, and the recogniser in `api/categorise.js` does nothing until it is
   there. Then save one page from each of her five categories and see what
   comes back; the model path has never run. Parked to 2026-12-17 at her word:
   *"Tomorrow."*
1. **The write view** — her own next task, named 2026-12-15 as she stopped:
   *"next would be to make the write view (not save) look more modern, and
   focus on writing and or editing a text that was 'clipped'."* Two things, and
   the second is the interesting one: the add panel should be brought into the
   new palette and typography, **and editing a clipped page should feel like
   writing**, not like a form around someone else's text. The reading page now
   sets the language to follow — serif for what is read and written, grey for
   what is only machinery. This is a continuation of today's design work, so it
   belongs with whoever has that context, not a cold start.
2. **Read in it, and highlight.** Everything needed is now there and almost
   nothing has been read. Twenty highlights would answer three open questions
   at once (below) that no amount of building can.
3. **The phone.** Checked at 375px in a browser, never on iOS. The selection
   tooltip is the thing to watch: iOS draws its own callout over a selection.
4. **The highlights page** — every highlight across everything, the one piece
   of phase 3 deliberately left out. Its shape depends on what twenty of them
   look like, so it waits for step 2.
5. **Phase 4 — saving from the browser.** The clipper, stripped and repointed.
   **She has now said what it is for** (2026-12-16): *"going forward, we want to
   have a clipper. the clipper should be able to recognize my writing, a
   research, a literature text, etc."* That recogniser is already built and
   lives behind the save (`api/categorise.js`), so the clipper inherits it and
   does not need its own. What is left for phase 4 is the capture itself —
   where she is when she wants to save: the browser, the phone's share sheet,
   a message someone sent her. **Ask her that before building**, and remember
   the vault's raw → WIKI two-step is gone and she will not support both.
6. **Phase 5 — connections.** Read "How AI is allowed to work here" first; it
   changes what this is. The groundwork is in: 1,051 of her own links,
   highlights that carry a note, and `claude-written` to tell her thinking from
   the AI's. Proposals only, always.

**Open questions she has not settled, and should not be settled for her:**

- ~~Density of the time line~~ — **settled 2026-12-15: roomy.** C3 was drawn
  beside it and not chosen.
- ~~Whether the AI's notes should be marked in the time line~~ — **settled
  2026-12-15:** a small `AI` in the margin, her own saves unmarked.
- ~~Whether the 111 AI notes are worth keeping at all~~ — **settled
  2026-12-16: deleted.** Hidden in the morning, gone in the evening. It was
  expected to take a month of her behaviour and took one day of looking at them.
- **Hebrew tags.** She has none, so Hebrew writing can only be tagged `hebrew`
  until she starts naming subjects in Hebrew. The matcher picks them up the day
  she does — and the categoriser can already read Hebrew, so the five
  categories work whatever language a thing is in.
- **Whether the categoriser is right often enough.** Unknowable until it runs.
  If it is wrong a lot, the answer is a better prompt or fewer categories, not
  more buttons. **And do not judge it from a handful of saves** — see the rule
  below about usage before launch.

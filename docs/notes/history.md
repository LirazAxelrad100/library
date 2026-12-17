# What happened, day by day

The running status log, and the bugs found while building. History: numbers
here were true when written. For what is true now, see CLAUDE.md.

## Status — 2026-12-17

**The day the clipper met the real web.** It was built the night before and had
never run. By the end of the day it had run on her own blog, on two Substack
posts, on a Substack note, on Yahoo Finance and on Equator — and every change
below came out of her using it, not out of planning.

**Twenty commits. Tests 63 → 84, passing throughout.**

### The write screen, from her own annotations

She marked up a screenshot with five complaints and they were all fair: a
`saved today` over an empty page, the search and pencil icons sitting there
while she wrote, a **Done** button that answered a question nobody asked
(*"what is done? is this like save? why?"*), and a `note` tag applied before
she had written a word. No default tag at all now, `← Back` instead of Done,
the saved line under the text and silent until it has something true to say,
the top icons away while writing, and no tag block until there is something to
tag. **She parked the bigger move** — the box into the time line, as the diary
does it — deliberately: *"i think the decision relay on how i will end up using
it… let's do only the writing exprience a little better, and wait with the big
change."*

### Four things a clipped page arrived carrying

Her own blog first, which turned out to be the worst possible first test — it
answers every automated request with 429, so its pictures cannot load anywhere
but a signed-in browser, and it is **not what the library is for**: *"the goal
is not for me to save my own writings."* Then other people's pages, where the
real bugs were:

- **Images as naked addresses** in the middle of the text — now references, and
  a link wrapped around a picture is unwrapped, which is how Substack marks up
  every image. *"This is making the experience unpleasant."*
- **The title printed twice**, once as a markdown heading she read as a tag:
  *"what is that tag and where is it coming from?"*
- **A note named after its writer.** A Substack note has no title, so the page
  lends it the profile line and the item saved as "John Cutler (@cutlefish)" —
  who, never what. *"I am not sure what is saved."* Now the first nine words.
- **Substack listed as an author** beside the writer. A site is not a person.

### A cookie notice marked up as `<article>`

She clipped 5,000 words of Arundhati Roy and got **32 words about cookies**.
Equator marks its cookie banner as `<article>` and its essay as `<section>`,
and the selector list had always trusted the first match it found. **The rule
it broke was already written in the extractor note** — a name is only ever a
hint about a container — applied to the junk filter and never to the selectors.
A named container now has to hold a third of the page's prose to win.

### Re-read and Archive gone, Delete made real

- **Re-read** fetched the page again *from the server*, which the clipper
  exists because the server cannot do. On most of what she saves now it could
  only fail or return less. It was also the one control that could overwrite
  her own writing.
- **Archive** and Delete were one feature under two names: both hid an item,
  both kept the row. Her decision settled it: *"no need for an archive feature,
  if i delete something let it go, remove it for the db, gone forever."*
- **Delete now deletes**, tags and highlights by cascade, and the dialog is
  finally true — it used to claim "cannot be undone" about a flag one update
  could clear. `docs/purge-deleted.sql` takes out the three rows hidden under
  the old rule; she has chosen to leave them.

### The phone

- **Edit and Delete took the top-right corner** while reading, as the write
  screen had done that morning: *"we dont need this options here and can use it
  for the delete and edit?"*
- **A bin on every entry in the stream** — it had been an archive box she read
  as a bin, and *"if she reads it as delete, it is delete"*.
- **Swipe an entry aside to uncover it**, her idea and the right one: the bin
  had been hidden on a phone because anything under a thumb gets pressed by
  accident. The gesture never deletes; it uncovers.
- **Share to the library from the share sheet** — an iOS Shortcut of one
  action, built and working from **Chrome** on her iPhone the same evening.
  iOS gives a web app no other way in.

### Two that were only about her own text

- **Editing started at the end.** `focus()` leaves the caret after the last
  character, so the pencil threw her at the last line of a long article.
- **The one field nobody gave a direction.** `#wText` — the field she writes in
  — had no `dir` at all, so Hebrew notes opened left-aligned. Every place that
  *shows* text had been through this twice.

### What the day cost in explaining rather than building

The Shortcut instructions assumed an app she had never opened and did not have,
named a menu item that does not exist on her iPhone, and said *Safari* four
times to someone who uses **Chrome** — which her screenshots had been showing
all day. The code was right the first time; the words were not.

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

## Open questions that got settled

- **Density of the time line** — settled 2026-12-15: **roomy**. C3 (tight, the
  `why` clamped to one line) was drawn beside it and not chosen.
- **Whether the AI's notes should be marked in the time line** — settled
  2026-12-15: a small `AI` in the margin, her own saves unmarked. Overtaken the
  next day, when the notes were deleted.
- **Whether the 111 AI notes were worth keeping at all** — settled 2026-12-16:
  **deleted.** It was expected to take a month of her behaviour to answer and
  took one day of her looking at them.

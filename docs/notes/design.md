# How it looks, and how it got there

The home page redesign, and the view structure it replaced.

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

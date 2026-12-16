# Library — spec

Phases 1 and 2 are built. The rest is still a draft, written to be argued with.

## The problem

Things worth keeping are scattered across bookmarks, Google Keep, an Obsidian
vault and a pile of folders on disk. None of them hold the part that actually
matters: *why* I kept it. Bookmarks are a URL and nothing else. The vault turns
every save into a filing decision. Folders remember nothing.

So the thing to build is not a better bookmark list. It is a place where a saved
thing and my thinking about it live together, and where the stuff already on my
disk can be pulled in rather than re-filed by hand.

## What it is

A library of **items**. An item is one thing worth keeping — an article, a PDF, an
image, a local file, a note I wrote myself — together with:

- **why I saved it** — the comment, in my words. The most important field.
- **highlights** — the parts of it I care about, each able to carry its own note.
- **tags** — light labels, not a folder tree.
- **links** — this item relates to that item, and a reason. Added by me now, and
  by AI later.

Deliberately no folders. Filing was the thing that made the vault stop working.

## What goes in it

| Kind | Example | What gets stored |
|---|---|---|
| `article` | a web page worth reading | a Markdown snapshot + the original URL |
| `pdf` | a paper, a manual | the file itself |
| `image` | a PNG of song lyrics, a screenshot, a diagram | the file + any text read out of it |
| `file` | anything already in my folders | the file, or a pointer to where it lives |
| `note` | a thought with no source | just the text |
| `doc` | a Google Doc | a snapshot of the text + the link back |

## Design decisions

**Snapshots, not links.** A saved web page is stored as text on my disk. Links rot,
sites disappear, paywalls appear. A URL alone is not a save. The snapshot is also
what makes highlighting and AI possible later — you cannot highlight a link.

**Highlights keep their quote.** Every highlight stores the actual text that was
selected, not only a position. Positions break when a document is re-saved or
re-extracted; the quote never does. Worst case a highlight degrades into a
quotation with a note attached, which is still worth having. This is the single
most important robustness decision in the spec.

**Originals are never modified.** Files are copied in, or pointed at, never edited
or moved. If this app is deleted tomorrow, nothing of mine is lost.

**Folders are a source, not a structure.** Measured: Documents holds ~39,000 files
but is almost entirely code. Downloads holds 113 files and 362 MB, and the
Desktop 25 screenshots.

Then the survey was read rather than trusted, and it changed the plan: Downloads
is not an archive of things worth keeping, it is a download folder. About a third
of it is passports, invoices and contracts. So the library takes the **vault**
and leaves Downloads alone. The lesson generalises — measure the folder before
writing the importer, and expect the measurement to cancel some of the work.

**Storage is one replaceable piece.** All reading and writing goes through a single
storage layer. Today it is SQLite plus a folder on disk. Moving to a hosted
database later is a change to that layer, not to the app.

**Search comes before cleverness.** Full-text search over everything — titles,
comments, highlights, and the body text of every item — is worth more than any
AI feature, and it is the groundwork AI needs anyway.

**No manual organisation at all.** Not reduced — removed. The evidence is in my
own two attempts: the Obsidian vault made every save a filing decision and I
stopped using it, and the clipper written to automate that filing spent ~370
lines and a config file sorting things into four folders I never opened.

So: the **why** is the only thing I am ever asked for, because it is the only
thing I actually want to write. Tags exist but are never required and are
*suggested*, never requested. Organisation is **derived** — full-text search now,
AI links later. The computer does the filing or nobody does.

The trap to avoid is tags becoming folders with extra steps. If a feature needs me
to be tidy, it will not be used; that is now a measured fact about me, not a
worry.

## Shape of the data

```
item       id, kind, title, author, source_url, source_date,
           file_path, text, why, created_at, status
highlight  id, item_id, quote, anchor, note, colour, created_at
tag        id, name
item_tag   item_id, tag_id
link       from_item, to_item, reason, made_by (me | ai), created_at
note       id, item_id, body, created_at      -- thoughts added later, over time
```

`why` is a field on the item because it is written once, at save time.
`note` is a table because thinking about something continues after you save it.

`status` was `inbox` / `kept` / `archived`. *Revised 2026-12-15:* only
`archived` still means anything. The first two were trying to be a triage queue
and ended up holding "her clippings" and "the AI's notes about them", which is a
fact about authorship — now carried by the `claude-written` tag, where it
belongs. The tabs are Time line, Cards, WIKI AI and Archived; none of them is a
status except the last.

`highlight` was added in phase 3: `id, item_id, quote, prefix, suffix, note`.
The quote and the ~40 characters either side, never an offset.

## Technical approach

Local-first, and following the clipper's rule of no dependencies:

*Revised: this described a local-only app. It became Supabase + Vercel so the
diary and the library could share one database and one login — see CLAUDE.md,
"Same Supabase project as the diary". Postgres full-text search replaced FTS5;
originals go to Supabase Storage under 5 MB and stay on disk above it.*

- **Node 24**, which has SQLite built in (`node:sqlite`) — no install, no build step
- **SQLite + FTS5** for records and full-text search
- **A folder on disk** for originals, one subfolder per year-month
- **Plain HTML, CSS and JavaScript** for the interface — no framework
- **Binds to 127.0.0.1 only**, like the clipper's helper

## Phases

Each phase ends with something usable. Nothing later is needed to get value from
what came before.

**Phase 1 — the spine.** Store an item and get it back. Add by dropping a file in
or pasting a URL; write the why; tag it; see everything in a list; search it; open
it. No highlighting, no AI. The point is to stop using bookmarks.

**Phase 2 — bring the vault in.** *Done, and the importer has since been
removed — it was a one-off, and there will be no further imports.* Import the Obsidian vault **flattened** —
the folder names survive as tags at most, never as structure. 260 notes and the
1,051 `[[wiki links]]` between them, which become real connections. Read-only:
the vault is not moved, changed or deleted, and every original's path is kept.

Downloads and the Desktop screenshots were **dropped from this phase after the
survey below was checked against the actual folder.** Of 113 files, roughly a
third are passport scans, an ID card, an apartment contract, insurance forms and
a decade of invoices — "full of temp stuff", in her words. A library of things
worth keeping is not where identity documents belong, and writing rules to tell
the two apart would have rebuilt the clipper's `rules.json`, the exact thing this
project exists to avoid. The vault was the part worth keeping.

**What phase 2 actually taught.** Three things, each of which changed the build:

1. *Measure the folder before writing the importer.* Downloads looked like the
   whole point and turned out to be a third identity documents. The survey
   cancelled more work than it caused.
2. *A wrong guess is worse than a plain fallback.* Titles taken blindly from a
   page's first heading would have renamed `Mindstorms` to `*December 1, 2004*`.
   Guarding the guess, and falling back to the filename, is the same lesson the
   clipper learned about folders.
3. *What she keeps and what she thinks are different things.* The vault's
   clippings and her WIKI pages share names but never share text — one is the
   article, the other is what she made of it. The library holds both without
   deciding that either is a copy of the other.

**Phase 4, updated 2026-12-16.** The spec below assumed the clipper would simply
be repointed. Two things have changed since. The vault's clip-then-write-a-page
method is gone and both will not be supported. And the clipper's job is now
named: *"the clipper should be able to recognize my writing, a research, a
literature text, etc."* — **that recogniser is already built**, as
`api/categorise.js`, and it sits behind the save so the clipper inherits it.
What is left to decide is the capture itself: where I am when I want to save
something.

**Phase 3 — reading and highlighting.** *Built 2026-12-15, except the last
sentence.* Select text, highlight it, attach a note to the highlight. The page
listing every highlight across everything is still to come — the right shape for
it depends on what twenty of them look like.

**Phase 4 — the clipper, stripped and repointed.**
Keep: `extract.js` + `to-markdown.js` (527 lines) — pulling a clean article out of
a messy page is the genuinely hard part and it already works.
Drop: `classify.js`, `rules.json`, `inbox.js` and the confirm-the-folder step
(~370 lines) — folder machinery for folders I never opened.
The popup then asks one thing: why am I saving this.

**Phase 5 — connections.** AI reads the items, the reasons and the highlights,
and proposes links between them with reasons. Proposals, always — I accept or
reject. An AI guess silently recorded as fact is worse than no guess.

*Updated 2026-12-16: it starts from nothing.* The 1,051 imported connections
came entirely from the AI's wiki pages and went when those were deleted — the
count is zero, which proved not one of them joined two things I had saved
myself. So phase 5 begins with my highlights and my reasons, which is the better
starting point anyway. And it is a **pull**, not a push: "show me everything I
have about X", asked when I want it. Nothing digests on a schedule; that is what
the wiki layer was.

**Phase 6 — Google Docs and the rest.** Pull in Google Docs, and whatever other
sources still hold things worth keeping.

## Open questions

- Does the app run only when I open it, or quietly in the background all day?
  *Leaning: only when opened. The one AI call runs at save time and nothing else
  runs at all.*
- ~~Copy files in, or point at them where they are?~~ Leaning: records and
  extracted text are stored; the original is pointed at on disk, and uploaded
  only when small and wanted on the phone. 294 MB in Downloads against Supabase's
  free 1 GB decides this.
- Images with text in them (song lyrics, screenshots) need OCR to be searchable.
  Worth doing, but it is a real piece of work — which phase?
- Does a phone ever need to reach this, or is a desk app genuinely enough?
- ~~**Storage, still open.**~~ **Settled 2026-12-16: one Supabase project,
  shared with the diary, and it stays that way.** Splitting the library into its
  own project was raised and closed: the free plan allows two active projects and
  both are taken. The move itself would have been trivial — six rows — so cost
  was never the reason, and the claim that it meant moving the whole import was
  wrong. Records and extracted text are stored; large originals stay on disk.
- **The library and the diary are two products**, and the library is not going
  to replace the diary. That is a condition I have not decided, not a plan.
- **An export is missing from both of them.** Everything I write lives in one
  hosted database with no way to get it out. That is the real protection, and it
  is not built.

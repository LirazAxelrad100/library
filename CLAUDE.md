# Library — working notes

Notes for Claude (and for me) on how this is built and why.
Short by design — the README is the user-facing doc, `docs/spec.md` is the plan,
this is the decisions.

## What it is

A place to save web pages, PDFs, images and thoughts, each with the reason it was
saved. Replaces bookmarks, Google Keep and an Obsidian vault.

Live: https://library-beta-beryl.vercel.app
Repo: https://github.com/LirazAxelrad100/library (public)
Supabase: the **diary's** project, `adytbgjgsncylyxzonmk` — same account, same
password. There is no separate login for the library.

## Status — 2026-12-14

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

- `npm test` — **68 tests**, passing.
- `/api/scan` refuses an unauthenticated call (401), a junk token (401) and a
  request carrying the deployed site's Host header (403), leaking no vault text.
- Phase 1, end to end against the real database, locally.
- All five tables exist with row level security on, confirmed over REST.
- The extractor against all 51 saved pages in her Downloads: 50 clean, 1 empty.
- The live deploy serves every file, `/api/extract` refuses unauthenticated
  calls there, and only the publishable key is shipped.

**Not yet verified — start here:**

- **Nothing has been saved through the live site.** Only locally. A 200 from
  Vercel means the files are served, not that the app works.
- Never opened on a phone, which is half the reason it is hosted at all.
- File upload has never been exercised: no PDF or image has been through it, and
  the `originals` storage bucket has never had anything put in it.
- Nothing has been read in the app yet — 232 items arrived, none have been
  opened, given a *why*, or moved out of the inbox.
- The two items she had saved by hand were deleted by her on purpose, as tests.
  They are soft-deleted, so the table holds 234 rows and shows 232.

## Picking this up again

1. `cd ~/Documents/projects/library && npm run dev` → http://127.0.0.1:4242
   (or just use the live URL; both talk to the same database).
2. Sign in with the **diary's** email and password. If it is forgotten again:
   Chrome's saved passwords under `liraz-diary.vercel.app`, or reset it in
   Supabase → Authentication → Users.
3. `npm test` before and after any change to `lib/` or `api/`.
4. To import the vault: `npm run dev`, sign in, then **Import vault** in the top
   bar. That button only exists on `127.0.0.1` — the deployed copy cannot read a
   disk and `/api/scan` refuses it anyway.
5. If an import goes wrong, `docs/undo-import.sql` takes it back out in one
   statement. Read it before the first run, not after.

## Key decisions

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
- **Five tag pairs share a prefix and are not the same subject** — `israel` /
  `israel-gaza-war`, `teaching` / `teaching-prep`, `facebook` /
  `facebook-post`, `israel` / `israel-berlin`, `work` / `work-pm`. Leave them.
  A shared prefix is not evidence.
- **13 `[[links]]` in the vault point at notes that do not exist.** They are
  dangling in the vault itself, not lost in the import. Nothing to fix here.
- **A WIKI page is labelled "Thought" in the reader's kind line** when it has no
  vault folder to show. Cards show the folder instead; the reader falls back.
- **No way to see all connections at once** — they are only visible from inside
  an item. A graph or a list across everything is a phase 5 question.

## Things to avoid

- **Do not add folders, and do not make tags required.** See above.
- Do not put a secret key in `config.js`. Publishable key only.
- Do not let the list query fetch `body` — a few hundred snapshots is megabytes
  of text that nothing is reading. `CARD_COLUMNS` in `app.js` exists for this.
- The snapshot body is arbitrary content from the open web. It is escaped before
  rendering and link hrefs are checked. Keep it that way.
- `clean()` must run before `findContent()`, never after.
- **`lib/frontmatter.js` is not a YAML parser and must not become one.** It
  handles the shapes the vault actually contains, which were counted first.
- **Never write a Supabase URL or key down twice.** `lib/supabase.js` reads them
  out of `config.js`, which is the file the browser loads, so they cannot drift.
  A test enforces it. See the bug below.
- Do not import Downloads. See above.
- See "Gotchas" above before chasing a row count that looks wrong.

## Next up

1. Save something through the **live** site, and open it on a phone. Both are
   still unproven and both are quick.
2. Read in it. 232 items arrived and none have been opened; the inbox is the
   point of the next sitting, not more building.
3. Phase 3 — reading and highlighting.
4. Phase 4 — the clipper, stripped and repointed at the library. **Start by
   asking her what the new saving process should be.** She has said the vault's
   raw → WIKI two-step is being replaced and she will not support both, so the
   shape of phase 4 is hers to decide, not the old clipper's to inherit. Until
   then her clipper still writes into the vault, and re-running the import is
   what brings new clips across — safe, and adds only what is new.

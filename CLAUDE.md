# Library — working notes

**Short on purpose.** This file is loaded at the start of every session, so it
holds only what is true now and the rules that stop known mistakes repeating.
The reasoning, the history and the bugs live in `docs/notes/` and are read when
they are needed:

| | |
|---|---|
| `docs/notes/extractor.md` | Turning a web page into stored text, and the four ways it has been wrong |
| `docs/notes/tags.md` | Tags, her five categories, and the recogniser |
| `docs/notes/text-and-direction.md` | Hebrew and English, and her own writing as plain text |
| `docs/notes/reading-and-editing.md` | The reading page, highlighting, editing, the time line |
| `docs/notes/writing.md` | The write screen: one screen for both halves, and how it knows which it is |
| `docs/notes/clipper.md` | The extension: why it exists, what it does not hold, and what has never run |
| `docs/notes/saving.md` | The browser-first layer: the queue, the cards, and the two ways it could lose writing |
| `docs/notes/design.md` | How it looks and how it got there |
| `docs/notes/decisions.md` | Why it is built this way, and the vault import |
| `docs/notes/history.md` | Day by day. Its numbers were true when written |

The README is the user-facing doc; `docs/spec.md` is the plan.

**Writing in these files:** correct a claim where it stands rather than deleting
it, and say what overtook it. Several wrong turns here are worth more as a
record than as a gap.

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

## What is true right now (2026-12-30)

**The live numbers. Everything historical is in `docs/notes/`.**

| | |
|---|---|
| Items | **126** — her 121 clippings and the 5 she has saved through the app |
| Hidden (`deleted = true`) | 3, all her own doing |
| Connections | **0.** All 1,051 came from the AI's pages and went with them |
| Tags | **8** that survived, plus her five standing categories in `app.js` |
| Highlights | 1, plus the first one taken from a note on 2026-12-26. **From that day a note can carry them** — `highlights.note_id`, null for the item's own text. Her use: marking a line inside a kept AI transcript |
| Tests | **200**, passing |
| Order | **The last edit, or the saved date if never edited** (2026-12-30, her decision). An edited entry shows both dates. One rule, `placeOf` in `store.js`. Tried with made-up rows, not yet by her. `docs/notes/reading-and-editing.md`, last section |
| Views | One stream, a search page with **one chip**, and **one write screen** for new saves and for editing. The reason is edited on the reading page by clicking it — **no Edit button** since 2026-12-18 |
| Opening an item | **A click on the time line opens the reading page**, no preview (2026-12-28, her idea). Back returns to the same place in the list. **Confirmed by her on the live site the same day**, on the computer and on her iPhone. **Keep hover styles on an entry inside `@media (hover: hover)`**: without it the first touch on the iPhone did nothing |
| Browser Back | **Works, and so does the phone's edge swipe** (2026-12-28): from any item, reading or writing, to the time line. Any new screen for an item must call `enterInside` and `leaveInside`. Tried with made-up rows, not yet by her. `docs/notes/reading-and-editing.md` |
| Titles | **Click the title on the reading page to change it** (2026-12-28), every kind of item. On her own notes an untouched title follows the first line. **Confirmed by her on the live site the same day.** iPhone not reported. `docs/notes/reading-and-editing.md`, last section |
| Editing | **Tap her own note's text** to write in it, caret on the word tapped (2026-12-22). A drag still highlights. A clipping still needs the pencil. **Back always leaves to the time line** (2026-12-26) |
| Highlighting while editing | **Built 2026-12-27**: the same tooltip in the write screen, and existing highlights show there. The missing-tooltip bug on the reading page was fixed with it. **Confirmed by her on the live site the same day**, on the computer. **Not tested on her iPhone yet.** `docs/notes/reading-and-editing.md`, last section |
| Capturing | **A clipped page, a link or a file opens on the reading page** (2026-12-26), so she can highlight at once. **Confirmed by her on the live site the same day**, with a Substack note she clipped and highlighted. A Substack note is found by the number in its address (`docs/notes/extractor.md`). `docs/notes/writing.md` |
| Formatting | **Two marks, from 2026-12-22**: `**bold**` and a `• ` bullet, a button and a shortcut each, on the one field that is both writing and editing. `format.js`. Her writing is still plain text — nothing else is rendered. **Confirmed by her on the live site**, signed in, the day it was built |
| Clipping | **The Chrome extension works**, on other people's pages — Substack notes and articles, Yahoo Finance, pictures and all. First real use 2026-12-17 |
| On a phone | **Share sheet → a Shortcut → `?clip=<address>`**, built and **working on her iPhone 2026-12-17**, from **Chrome** — she does not use Safari. The address only, so the server fetches the page. `docs/notes/clipper.md` has the steps |
| Deleting | **Real, and now visible.** The row goes, tags and highlights with it. No archive, no undo, and still no export. The entry left the screen only on reload until **2026-12-20**, when she found it on the live site and the phone |
| AI in the app | **Three calls, and two of them wait to be asked.** `api/categorise.js` tags at save time, by itself, cheap. `api/summarise.js` reads a PDF or an article, Opus, **only when she clicks** the *Summarise* icon at the top of the reading page (2026-12-26). `api/ask.js` answers questions about either on the reading page, Sonnet, **only once she opens the conversation and sends one** — built 2026-12-26 and **confirmed by her on the live site the same day**. Nothing else |
| Saving | **Browser first** since 2026-12-16 — `store.js`. Confirmed by her, signed in and with the wifi off |

**Gone, and not coming back:** the add panel and its three kind tabs, the
reader's in-place editor with its Save and Cancel, the vault importer, the Cards view, the tab bar,
the month-jump strip, the WIKI AI tab, the *Only mine* and *AI notes* chips,
*Re-read all pages*, the AI's 111 pages and every connection derived from them,
and — from 2026-12-17 — **Re-read** itself, **Archive** in all four places it
lived, and the soft delete.

**Never tested, still:** ~~**the PDF conversation**~~ — **all of it ran on the live site on 2026-12-26**, signed in, the day it was built: the conversation (*"ok, it works"*), *Keep as a thought*, and then a highlight taken from the kept transcript. Both new columns have carried real rows. And the **swipe-to-delete** built 2026-12-17. ~~File
upload~~ — **a PDF went through it 2026-12-19**, and it worked; what she saw
was a red error produced by the app uploading it twice. ~~The phone~~ — **she used it on her own iPhone on 2026-12-16** and said
so when this file still claimed otherwise. 375px in a browser is still not
iOS, so anything built for touch is unproven until she says it worked; but
"never on a phone" was wrong, and twice-repeated. ~~The model path of
`api/categorise.js`~~ — **it ran for the first time on the evening of 2026-12-16**, and
tagged two pasted paragraphs of her Substack correctly. The recogniser is live.

## Picking this up again

1. `cd ~/Documents/projects/library && npm run dev` → http://127.0.0.1:4242
   (or just use the live URL; both talk to the same database).
2. Sign in with the **diary's** email and password. If it is forgotten again:
   Chrome's saved passwords under `liraz-diary.vercel.app`, or reset it in
   Supabase → Authentication → Users.
3. `npm test` before and after any change to `lib/` or `api/`.
4. There is no importer any more — see `docs/notes/decisions.md`.
   `docs/undo-import.sql`
   is kept, because it is still the one statement that takes the 232 imported
   items back out if she decides they are not worth having.

## Known rough edges, not yet fixed

- ~~**The delete dialog overstates itself.**~~ **Settled 2026-12-17: Delete
  really deletes.** Her decision — *"no need for an archive feature, if i
  delete something let it go, remove it for the db, gone forever"* — so the row
  goes, tags and highlights with it by cascade, and the dialog says so. The
  three rows hidden under the old rule are still in the table:
  `docs/purge-deleted.sql` takes them out when she wants. **With no export,
  this is the one action with no way back** — which makes the export the next
  thing worth building.
- ~~Five tag pairs share a prefix~~, ~~13 dangling `[[links]]`~~, ~~a WIKI page
  labelled "Thought"~~, ~~no way to see all connections at once~~ — **all four
  stopped existing on 2026-12-16** when the AI's pages went. The tags were
  cleared with them, the links are at zero, and there are no WIKI pages left to
  mislabel. The lesson that outlived them: **a shared prefix is not evidence**
  — `israel` and `israel-gaza-war` were never the same subject, and nothing
  should merge tags on a guess.
- **No way to see all highlights at once** either, for the same reason and with
  the same answer: build it after twenty exist, not before. **When it is built
  it has to show where each one came from**, now that a mark can be taken from
  a note as well as from the piece itself.
- **A highlight whose text has changed stops drawing.** By design — the row and
  its note stay — but nothing tells her it has happened. If re-extraction ever
  becomes common, an orphaned highlight needs somewhere to show itself.
- ~~**The thought box is a fixed six rows**~~ — **fixed 2026-12-16** with the
  write screen, which grows with the text and is capped, as the diary's
  composer is.
- ~~**The write screen's file upload is still untried.**~~ **Tried
  2026-12-19, and it works.** The first PDF uploaded and then showed *"The
  resource already exists"* in red, because `#file` was wired twice and the
  attach ran twice. Fixed, with a test — and the upload now says *"Done, the
  file is attached."* when it works, which it never did before.
  `docs/notes/writing.md`.
- ~~**The categoriser has never run against the real model.**~~ **It has, from
  2026-12-16 evening.** `LIBRARY_AI_KEY` is set in Vercel (Secret, Production)
  and pasting two paragraphs of her own Substack into a fresh write screen
  brought a tag back. What is still unknown is whether it is *right* often
  enough, and that needs real saves, not a verdict tonight.
- ~~**An image or a PDF still cannot be tagged**~~ — **a PDF can, from
  2026-12-19**, if she summarises it: the summary goes to the recogniser like
  any other text. **An image still cannot**, and that is not a bug: `takeFile`
  reads a file's text only when the kind is `note`, so a screenshot reaches
  `api/categorise.js` with an empty body and comes back `nothing to read in it`.
  It looks exactly like a broken key. It is not.
- **Nothing can be exported.** Her items, reasons and highlights exist only in
  Supabase, and neither this app nor the diary has a way to get them out. Raised
  2026-12-16 and not yet built; it is an afternoon, and it is the only thing
  that protects her writing from any mistake of ours.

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

**The local dev server has no API key, so the recogniser can never tag anything
on `127.0.0.1:4242`.** `dev.js` requires `api/` directly and loads no env file,
and there is no `.env` in the project, so `process.env.LIBRARY_AI_KEY` is
undefined and `api/categorise.js` returns at its `if (!key)`. This is the single
biggest reason 2026-12-16's evening went the way it did: the key was correctly
set in Vercel and being tested against a server that could never see it.
**Anything about the recogniser has to be tested on the live site**, or `dev.js`
needs teaching to read a key file. The app now says so out loud — the tags field
reads *"not tagged — no key set on the server"* — but it will say that
constantly in local development, which is accurate and will get annoying.

## Running SQL in Supabase — read this before the next schema change

**Every policy now has a `drop policy if exists` before it.** Four did not, so
the file's own claim to be safe to re-run was false — a second run would have
stopped at *policy already exists*. Fixed 2026-12-15. It does mean the dialog
below appears for the whole file.

**~~Fixed 2026-12-15~~ — it was fixed for six of the nine, and the claim above
was wrong until 2026-12-26.** The two storage policies, `own files read` and
`own files write`, never got a `drop`: they live in the *File storage* section
rather than with her own tables and were read as a different kind of thing.
They are not. Re-running the file to add one column failed at them —
*`ERROR: 42710: policy "own files read" for table "objects" already exists`* —
and it will fail at any new `create policy` written without one. **All nine are
guarded now**, and the count is the check: `grep -c '^create policy'` and
`grep -c 'drop policy if exists'` must match.

**An error anywhere undoes the whole file.** The editor runs the script as one
transaction, so when the run above stopped at line ~235 the column added at
line 94 was rolled back with it — `notes.source` did not exist afterwards,
though two thirds of the file had "run". **There is no partial run of this
file**, which is the good news: it is all or nothing, so a failed run leaves
nothing half-applied to work out. Check the thing you were adding actually
arrived — PostgREST will say, with no password needed:
`curl -s "$SUPABASE_URL/rest/v1/<table>?select=<column>&limit=1" -H "apikey: <publishable key>"`
answers `[]` when the column is there and `42703 column does not exist` when it
is not.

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

## Things to avoid

- **Do not add folders, and do not make tags required.** The whole lesson of
  this project; `docs/notes/decisions.md`.
- Do not put a secret key in `config.js`. Publishable key only.
- Do not let the list query fetch `body` — a few hundred snapshots is megabytes
  of text that nothing is reading. `CARD_COLUMNS` in `app.js` exists for this.
- The snapshot body is arbitrary content from the open web. It is escaped before
  rendering and link hrefs are checked. Keep it that way.
- **An error message must name something she can act on.** *"The resource
  already exists"* was true of the API and false about her: the app had
  uploaded the file twice and was tripping over itself, while the words
  suggested she had attached it before. Report the world, not the call.
  `docs/notes/writing.md`.
- **Hiding an empty field removes the only way to fill it.** The `why` box was
  hidden on an item that had none, to keep a form off every page — correct —
  but nothing else could set a reason, so 121 items could never have one and
  the code had quietly made her decision for her. Her question: *"if i have no
  technical way to add them how can i go back and fill them?"* A quiet prompt
  is not a form. `docs/notes/reading-and-editing.md`.
- **A field that shows what something has must be able to take it away.**
  `saveTags` only added, so a tag she deleted came straight back on the next
  load, and clearing the field did nothing. It syncs now.
  `docs/notes/writing.md`.
- **Tag changes are not covered by the offline layer** and are lost with no
  connection. The writing is not. Same note.
- **Do not write to `items` anywhere but `changeItem`.** Two routes to one table
  is a bug nobody will find. `docs/notes/saving.md`.
- **A row has three copies, and the stream's is `state.items`.** The queue, the
  cache and `state.items` — and the third is the one `renderList()` draws.
  `changeItem` flagged a deleted row there instead of removing it, so a delete
  she made stayed on screen until a reload. `store.cards()` had filtered
  `deleted` out since the day it was written and had a passing test for it,
  which is why nothing caught this for three days. Keeping two of three in step
  is not keeping them in step. `docs/notes/saving.md`.
- **Do not write a queued change with `upsert`.** An upsert must be able to
  insert, so Postgres checks the whole row before finding the conflict, and a
  patch without `kind` is refused outright — this reached her and stalled two
  lines she had written. Update, then insert only if nothing was updated.
  `docs/notes/saving.md`.
- **Never call `changeItem` when nothing changed.** It stamps `updated_at`, and
  that moves the item to the top of the time line.
- **Do not invent a `created_at`.** A default that is right for a new item
  rewrites history on an old one — it nearly reset the saved date of every page
  she edits. Same note.
- **A highlight knows which text it came from, and `paintReader` is the only
  thing that draws the reader.** `note_id` null means the item's own words; set
  means that note's. Rebuild before painting or marks stack on marks, draw the
  body from `state.bodyHtml` or the link to the original is thrown away, and
  await the notes *before* the highlights or a mark inside one lands on nothing.
  All three were real. `docs/notes/reading-and-editing.md`.
- **`#wShade` must stay laid out exactly like `#wText`.** It carries the
  highlights behind the field; a font, padding or width changed on one and not
  the other puts the yellow on the wrong words.
- **A tap edits, a drag highlights — keep them apart.** Tapping her own note
  opens it for writing; a selection in the body must always win, or selecting a
  sentence to highlight would open the piece for editing instead. Only her own
  notes, never a clipping. `docs/notes/reading-and-editing.md`.
- **Her writing takes two marks and no more.** `**bold**` and a `• ` bullet,
  added 2026-12-22 because she asked for them. "No markdown" still stands for
  everything else — a heading, a link, a quote or an emphasis that fires on
  something she typed for another reason is the poem bug coming back.
  **A dash at the start of a line means nothing** and must keep meaning nothing:
  her old notes are full of them. `format.js`, `docs/notes/text-and-direction.md`.
- **Never set `.value` on `#wText` to change her words.** It empties the
  browser's undo stack, so one button press costs her the whole session's undo.
  One splice through `applyMark`, which uses `insertText`. Same note.
- **Do not use `dir="auto"` for text that is shown.** It is first-strong, and
  first-strong puts Hebrew lines on the left. `baseDir` / `setDir`. Fields she
  types into are the exception. `docs/notes/text-and-direction.md`.
- `clean()` must run before `findContent()`, never after.
- **Do not add `woocommerce`, `tribe`, or any plugin name to `JUNK_PATTERN`.**
  WordPress puts them all in the body's class attribute;
  `docs/notes/extractor.md`.
- **A name is not evidence, and `JUNK_PATTERN` is only ever a hint about a
  container.** Four things have now been deleted for what they were called —
  `container-with-sidebar`, the WordPress body classes, Substack's
  `newsletter-post`, and every subheading on Substack (`header-anchor-post`).
  The pattern must never be applied to something that is not furniture by
  nature: `body`, `html` and `h1`–`h6` are excluded outright, and a container
  needs a second reason — `holdsArticle`, its size, its link density. Same
  note.
- **Do not gate `removeCardLists` on link density.** It was tried; a real
  related-posts block measures 0.10. `docs/notes/extractor.md`.
- **`lib/frontmatter.js` is not a YAML parser and must not become one.** It
  handles the shapes the vault actually contains, which were counted first.
- **Never write a Supabase URL or key down twice.** `lib/supabase.js` reads them
  out of `config.js`, which is the file the browser loads, so they cannot drift.
  A test enforces it. `docs/notes/history.md`.
- Do not import Downloads. `docs/notes/decisions.md`.
- See "Gotchas" above before chasing a row count that looks wrong.
- **Do not build anything that rewrites her saved text in bulk.** One did, and
  it destroyed a poem she had written a third of herself. A warning in a dialog
  is not a guard. `docs/notes/extractor.md`.
- **Do not argue from how little she has used something unfinished.** Twice in
  one day I read "5 items saved" as evidence about the product; it is evidence
  that the product is three days old. Her words: *"please dont assume useage
  before we finish it."* Arguments come from design, or from the diary, which
  works and which she lives in.
- **Do not turn one of her conditionals into a plan.** *"If I like it I might
  write my diary here"* became an architecture and then an argument against
  something she wanted. A maybe stays a maybe until she decides it.
- **A tag the matcher found must never stop the model being asked.**
  `offerTags` returned early if the field had anything in it, so one word in a
  file name closed the question — and `research`, `literature` and `my-writing`
  are never words in the piece, which is the only reason the model exists.
  `docs/notes/tags.md`.
- **"Not synced" is sometimes "never built".** The reading page appeared to be
  out of step with the tags; it had no tag markup at all. Check whether the
  thing exists before looking for what is wrong with it — and say so, because
  she was about to leave it as a glitch that might heal.
  `docs/notes/reading-and-editing.md`.
- **Anything that can now hold text did not always.** A PDF got a body for the
  first time on 2026-12-19 and three things broke at once that had been correct
  for days: the tagger, the way back from the write screen, and the reading
  page, which showed a stored file only when there was no text and so hid the
  paper behind its own summary. `docs/notes/writing.md`.
- **An article and a PDF get the same features and the same screen.**
  `sourceOf` in `app.js` and `lib/source.js` are the only places that know which
  is which. The one real difference: a PDF's own text is not stored.
- **No new places for actions.** On the reading page they are the icons at the
  top or the lines under the text. A line above the text was missed by her while
  she was looking for it (2026-12-26).
- **AI here waits to be asked.** The rule is cheap at save time, expensive at
  ask time — and the one expensive call, `api/summarise.js`, is on the reading
  page and does nothing until she clicks it. Anything that reads
  a whole document, or costs real money, must be a thing she starts. Never an
  upload, never a save, never a page opening. `docs/notes/decisions.md`.
- **Nothing writes over her words.** ~~The summary checks there is no text three
  times.~~ From 2026-12-26 no summary is put in an item's text at all: it is a
  row of its own, beside it. `docs/notes/writing.md`.
- **Do not make her tag things by hand.** Offered five buttons to tap, her
  answer was *"no reason for me to do it manually."* Buttons are for fixing a
  wrong guess, never for doing the work.

## Next up

**Read this first: the imported items are not the product.** See "Re-read is a
debugging tool" in `docs/notes/extractor.md`. Work on what happens when she saves something new. And
read the five points at the top of this file before proposing anything.

0. ~~**`LIBRARY_AI_KEY` in the library's Vercel project.**~~ **Done
   2026-12-16.** The recogniser is live and has tagged real text. What is left
   of it is use: save things from each of her five categories over the coming
   days and see whether the answers are worth having. **Do not judge it from a
   handful** — see the rule about usage before launch.
0a. **Her blog cannot be read by the extractor, and turning the block off is
   not the answer.** `lirazaxelrad.com` answers every automated request with
   **HTTP 429 and a Vercel Security Checkpoint** — Attack Challenge Mode, which
   **she turned on deliberately**: *"we activate it because many bots were
   visiting the site screwing up the stats."* So it stays on. A browser
   user-agent does not get past it (tested), every path is challenged (`/rss.xml`,
   `/feed.xml`, `/index.xml`, the post — all 429), and an IP allowlist is no use
   because the library's function has no fixed IP. **The way through is a Vercel
   firewall custom rule on the `homepage` project**: bypass the challenge for a
   request carrying a secret header, which `api/extract.js` then sends for her
   own hosts only. Bots never send it and her stats stay clean. **Unverified:
   whether custom firewall rules are included on her Hobby plan — check that
   before building anything on it.** Until then, pasting the text works and
   needs nothing.
1. ~~**The write view.**~~ **Built 2026-12-16**, both steps: the browser-first
   layer (`docs/notes/saving.md`) and the screen itself
   (`docs/notes/writing.md`). One screen for new saves *and* for editing a
   clipped page, no kind tabs, a grey non-editable date, title and author only
   when something came with them, the why asked once for captured content,
   `#diary` dropped, both dates on an item, and **no Save button**. Reworked
   on **2026-12-17** against her own annotations of it — no default tag at all,
   `← Back` instead of `Done`, the saved caption under the text and silent
   until it has something to report, the top icons away while she writes, and
   no tag block until there is something to tag (`docs/notes/writing.md`).
   **The box is still a screen of its own, and she parked the move into the
   time line deliberately**: it depends on whether this turns out to be more
   for reading or for writing, and the capturing half does not exist yet.
   What is left of it is her own use of it.
   ~~Still to check: whether the 121 imported clippings carry their import
   moment in `updated_at`.~~ They do, and so did only opening an item, so
   nothing before 2026-12-30 12:52 UTC counts as an edit. **Check on the live site that no old
   clipping sits at the top by mistake.**
   Her words when she asked for it, 2026-12-15:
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
3. **The phone.** ~~Never on iOS~~ — **she used it on her iPhone 2026-12-16**.
   What is still unproven is anything built for touch since: the
   **swipe-to-delete** on a stream entry (her idea, 2026-12-17) has only met
   synthetic touch events at 375px. The selection tooltip is the other thing to
   watch: iOS draws its own callout over a selection.
   `docs/notes/reading-and-editing.md`.
4. **The highlights page** — every highlight across everything, the one piece
   of phase 3 deliberately left out. Its shape depends on what twenty of them
   look like, so it waits for step 2.
5. ~~**Phase 4 — saving from the browser.**~~ **Built 2026-12-17, and never
   run** — `docs/notes/clipper.md`. A Chrome extension in `extension/`, loaded
   unpacked; it sends the page's HTML to `api/extract`, which cleans it with the
   same rules it uses for a page it fetches, and hands it to the write screen
   through the library page's own storage. It holds no account of hers. **The
   first run is hers**, and `background.js` has never executed anywhere.
   **This also replaces 0a above for her own blog**: the browser is past the
   security challenge that the server cannot get through.
   The original note, kept because it is what it was for:
   **She has now said what it is for** (2026-12-16): *"going forward, we want to
   have a clipper. the clipper should be able to recognize my writing, a
   research, a literature text, etc."* That recogniser is already built and
   lives behind the save (`api/categorise.js`), so the clipper inherits it and
   does not need its own. What is left for phase 4 is the capture itself —
   where she is when she wants to save: the browser, the phone's share sheet,
   a message someone sent her. **Ask her that before building**, and remember
   the vault's raw → WIKI two-step is gone and she will not support both.
6. **Phase 5 — connections.** Read "How AI is allowed to work here" in
   `docs/notes/decisions.md` first; it changes what this is. **It starts from
   nothing** — the 1,051 imported links came entirely from the AI's pages and
   went with them, which proved none joined two of her own saves. The
   groundwork that is left is better anyway: her highlights, each able to carry
   a note, and her reasons. Proposals only, always.

7. **Ask about a PDF — built and working, 2026-12-26.** A conversation with
   the model on the reading page, about the PDF she is looking at. Her words:
   *"i want to be able to continue the conversation without changing context."*
   **Read "Asking about a PDF you have already summarised" in
   `docs/notes/decisions.md` before changing any of it** — the shape, the
   caching that makes it affordable, and her three decisions are there.
   What exists: `api/ask.js` (Sonnet, the PDF cached between turns), the panel
   under the body in the reader, `notes.source` for a kept transcript, and 21
   tests. **Live from 2026-12-26** (`64397ce`), schema run, and she confirmed
   it on the live site the same day: *"ok, it works."* Nothing of it can be
   tried on `127.0.0.1` — the local server has no key, as with the recogniser.
   **All of it confirmed by her the same day**, including *Keep as a thought*
   and then marking a line inside the transcript it saved.
   **Still open, and only use will answer it:** whether Sonnet is enough here,
   ~~and whether a clipped article should get the same panel~~ (it did, the same
   day: *"make them the same"*).

8. ~~**Summarise an article.**~~ **Built 2026-12-26 and used by her the same
   day.** Then her question, *"why would we have a different... between a
   captured article or uploaded pdf?"*, made the two the same: one summary box,
   one length (200 to 250 words), one Ask. `docs/notes/writing.md`, last
   section. **Waiting for her:** the new length, a PDF's summary in the box,
   and the first question about an article.
9. **Highlighting inside a PDF.** Would need its text kept, not only the file.
   Raised 2026-12-26 as a separate, bigger decision. Hers to make.

**Open questions she has not settled, and should not be settled for her:**

*(Three were settled and have moved to `docs/notes/history.md`: the time
line's density, whether AI notes should be marked, and whether they were worth
keeping at all.)*

- **Hebrew tags.** She has none, so Hebrew writing can only be tagged `hebrew`
  until she starts naming subjects in Hebrew. The matcher picks them up the day
  she does — and the categoriser can already read Hebrew, so the five
  categories work whatever language a thing is in.
- ~~**Whether a sixth category is needed.**~~ **Settled 2026-12-17: five, for
  now.** A Yahoo Finance article came back untagged, correctly — money and
  markets are none of her five, and the model is told to choose none over a
  weak guess. Offered a sixth, her answer was *"leave five."* The evidence for
  one, if it comes, is **the same word typed by hand several times** over a
  week of real clipping, which also settles whether it is `finance`, `markets`
  or `investing`. Do not propose it again before that.
- **Whether the categoriser is right often enough.** Unknowable until it runs.
  If it is wrong a lot, the answer is a better prompt or fewer categories, not
  more buttons. **And do not judge it from a handful of saves** — see the rule
  below about usage before launch.

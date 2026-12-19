# Tags, categories, and working out what a thing is

How something gets labelled without her doing it by hand.

## Recognising what a thing is — the direction for the clipper (2026-12-16)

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

## Her five categories, always offered (2026-12-16)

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

## The key went in, and nothing could be seen — 2026-12-16, evening

`LIBRARY_AI_KEY` was set in the library's Vercel project (Secret, Production,
added 18:29) and a rebuild went up after it. The recogniser still showed no
tags, and it took an hour to find out why, because **not one of the attempts
was a test of the recogniser at all**:

- **The local dev server has no key.** `dev.js` requires `api/` directly and
  loads no env file, and there is no `.env` in the project. So on
  `127.0.0.1:4242` `process.env.LIBRARY_AI_KEY` is undefined, `categorise.js`
  takes its `if (!key)` branch, and no tag can ever appear. **Anything about the
  recogniser has to be tested on the live site, or `dev.js` needs to read a
  key file.**
- **An image carries no text.** `takeFile` reads a file's contents only when
  the kind is `note`; a screenshot or PDF saves the file and leaves the body
  empty, so `categorise.js` returns at `if (!body)` before the model. Expected,
  but it looks identical to a broken key.
- **Her own site blocks the fetch.** `https://lirazaxelrad.com/posts/what-else`
  answers an automated request with **HTTP 429 and a Vercel Security
  Checkpoint** page, so `api/extract.js` is handed a bot challenge instead of
  the post and the app correctly reports "The site answered 429". Her blog is
  on Vercel too; this is its firewall, not a bug here.

**What was verified, and does not need checking again:** the key is valid, and
`claude-haiku-5-5` answered `["buddhism"]` to a sample dharma text in a direct
call using this file's own prompt and model — HTTP 200, 9 output tokens. The
model path itself works. The variable is in the right project under the right
name. The live `app.js` is byte-identical to the local one.

~~**Still true: nobody has yet seen the recogniser run inside the app.**~~
**Overtaken the same evening.** She copied two paragraphs out of an old
Substack post of hers, pasted them as the first thing into a fresh write screen
on the live site, and the tag appeared. **The recogniser has never been broken.**
Every empty field today came from a path that could not reach it: the local
server with no key, an image with no text, and a URL the extractor was never
allowed to fetch. The only thing missing was a way to tell those apart, which
is what `reason` and `fault` are for now.

**`lirazaxelrad.com` is not in `HER_SITES`** — only the two Substacks are. Her
blog lives on her own domain, so a post of hers gets no `my-writing` from
`hersByAddress()`. One line, not yet changed.

**The lesson, and it is the expensive one: a feature that fails silently cannot
be set up.** Four different causes return the same empty list with no reason,
by design, so the first run had no way to say which it was. If this is picked
up again, the first change should be a reason on the response — and a way to
see it that does not involve developer tools, because she will not open them.


## A match must never close the question (2026-12-19)

`offerTags` began with `if ($('tags').value.trim()) return;` — if the field has
anything, do nothing. That reads as politeness and is a bug, because the two
halves of this system are not interchangeable:

- **The matcher** finds tags whose words are in the text. It is free, instant
  and can only ever find what is written down.
- **The model** says what a thing *is*. `research`, `literature` and
  `my-writing` are never words in the piece — that is the entire reason it
  exists.

So a matcher hit silenced the only half that could answer the question. Found by
her on the first PDF she summarised: the file was called *Levin Doctor Biology,
Buddhism, and AI Care…*, `buddhism` and `ai` came out of that at upload, and the
summary — when it finally arrived — was never shown to the model at all. Her
report: *"the tagging system did not recognize it's a research (but did ai and
buddahism)."*

**Now:** the matcher still only fills an empty field, and the model is asked
every time. `recognise` only ever adds and leaves anything she has typed alone,
so asking more often cannot cost her a tag — only a fraction of a cent, on
Haiku.

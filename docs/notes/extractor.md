# Extractor — how a page becomes a snapshot

Everything about turning someone else’s web page into stored text: what gets
stripped, what gets kept, and the four separate ways it has been wrong.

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

## A Substack post called a newsletter (2026-12-16)

**Her first real capture through the write screen, and it came back empty.** The
title, the writer, the link and the tags all arrived; the text was two stray
headings — `#### Discussion about this post` and `### Ready for more?`.

Reproduced straight away by running the page through the library's own
extractor: **97,402 characters of text went into `clean()` and 98 came out.**

Substack wraps every post in:

```html
<article class="typography newsletter-post post">
  <div class="available-content"> … the article … </div>
</article>
```

`JUNK_PATTERN` matches `newsletter`, so `clean()` deleted the article whole. The
two headings that survived were the only prose *outside* it.

**This is the third time a container has been removed for what it is called** —
`container-with-sidebar` on dhammatalks.org, the WordPress `body` class list,
and now this. The guard that existed, `holdsMain`, spares anything wrapping a
`<main>`, and **Substack has no `<main>` at all**, so it could not help.

The guard is now `holdsArticle`, and asks a second question: does this element
contain a container the extractor already recognises as an article body
(`CONTENT_SELECTORS`, whose very first entry is Substack's own
`article .available-content`)? If so it is not furniture, whatever it is called.

Below 400 characters the selector scan is not reached at all, so a genuine
newsletter box, a short "related" strip and the like go exactly as before. Both
halves are tested.

**The rule this keeps proving: a name is not evidence.** `newsletter-post` is a
post, `container-with-sidebar` is not a sidebar, and `israel-gaza-war` is not
`israel`. Three different bugs, one mistake. The junk pattern can only ever be a
hint, and anything acting on it needs a reason to believe the element is really
furniture — its size, its link density, or what it contains.

Checked after the fix: this post 10,808 chars, accesstoinsight.org 6,085,
dhammatalks.org MN118 19,488, productcompass.pm 7,620 — all under 60 ms.

**Anything she captured before the fix still holds the empty text.** Re-read in
the reader fetches the page again and replaces it.

## Her subheadings, deleted by the anchor link beside them (2026-12-16)

Same capture, reported minutes after the one above: *"and her subtitles were
removed"*. True — **all eleven of them**, and the post came back as one wall of
text.

Substack puts `class="header-anchor-post"` on every subheading in a post. It is
for the little anchor link that appears beside a heading on hover. The junk
pattern matches `header-`, so `isJunk` removed each `<h3>` on its own.

`isJunk` now answers **false for `h1`–`h6` outright**, as it already did for
`body` and `html`, and for the same reason: these are structure, and a class
test run against structure removes the document. A heading inside real furniture
still goes, because the furniture does — the footer's `<h2>` leaves with the
footer. The only thing now kept that was not before is a heading whose list of
related posts is a *sibling* rather than its parent: one stray line, against the
structure of every post on Substack. Both halves are tested.

**That is the fourth time**, and the three before it are above and in CLAUDE.md.
The pattern is not that the junk list is wrong. It is that **the junk list is a
hint about a container**, and it keeps being applied to things that are not
containers: a document, a post wrapper, a heading.

Numbered subheadings also came out as `### 1\. Crying at work`. Correct
markdown — a leading `1.` would otherwise start an ordered list — but after
`### ` it cannot, and the write screen shows the stored text as text, so the
backslash was hers to read past. Unescaped in the heading case only.

After this: the post is 11,272 characters with all eleven subheadings;
accesstoinsight.org 6,085, dhammatalks.org MN118 19,488, productcompass.pm
7,620, all unchanged and all under 61 ms.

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

## What a clipped post arrived carrying (2026-12-17)

She clipped her own blog post, opened the write screen and found four things
wrong with the top of it. All four were in the extractor, not the clipper, and
all four are fixed in `lib/readable.js` and `api/extract.js`. Her site's built
HTML is at `~/Documents/projects/homepage/dist/client/posts/<slug>/index.html`,
which is **how to reproduce any of this without her**: the server cannot fetch
`lirazaxelrad.com` at all (429), but the file the clipper would have read is on
this disk.

**1. Sixty characters of address per picture.** The body was full of
`![](https://lirazaxelrad.com/assets/posts/what-else/03.webp)` — her words:
*"this is making the experience unpleasant."* Pictures are now **markdown
references**: `![alt][1]` where the text is, and `[1]: https://…` collected at
the foot of the item (`withImageRefs`). `renderMarkdown` in `app.js` resolves
them and hides the definition lines, so the reading page shows the pictures as
before. Nothing is uploaded and the body is still one piece of standard
markdown, which matters for the export that does not exist yet.

**2. The title, printed twice.** The page's `<h1>` repeated the title that is
already in its own field — and as markdown it arrived as `# מה עוד?`, which she
read as a tag: *"what is that tag and where is it coming from?"* She had no
reason to read it any other way. `dropRepeatedHeading` removes the first
heading when the title already contains it **and nothing but whitespace comes
before it**. A heading repeating the title further down is the writer's doing
and stays.

**3. The byline block.** Her picture, a link with her name and the date, which
she described as *"multiple links and no text"*. All three are read into fields
before cleaning runs, so what is left in the text is noise. `removeBylines`
drops a container named `byline`, `author-info`, `post-meta`, `entry-meta` or
`article-meta` — **gated twice**, because this project keeps relearning that a
name is not evidence: never a container holding the article, and never one
longer than 25 words. A `post-meta` full of prose stays.

**4. The subtitle stays**, deliberately. It is the post's own standfirst and it
reads as the opening line, even though it is also in `description`.

**Checked** on her real post: 824 words, the cover picture still first as
`![מה עוד?][1]`, the heading gone, the byline gone, the author and date still
correct in their own fields, and the five addresses at the foot. The renderer
was checked in a browser: both pictures drawn, no definition lines shown, and
a blockquote in the middle does not lose the pictures after it (it renders by
calling `renderMarkdown` again, so the references are saved and restored).

**Not checked: whether her blog's pictures load at all.** Every request to
`lirazaxelrad.com` from outside a browser session answers 429, images included
— so they will draw for her, who has the challenge cookie, and not for anyone
she ever shares an item with. If they turn out blank in her own reader, the
answer is to upload them, not to keep the addresses.


## Two more, from the first clip of someone else's page (2026-12-17)

Her own blog was the wrong first test. The second was a Substack note —
`substack.com/@cutlefish/note/c-410418577` — and it showed two things her blog
never could.

**A picture wrapped in a link to itself.** Substack puts every image inside an
`<a>` pointing at the same picture. In markdown that is
`[![][1]](https://substackcdn.com/image/fetch/$s_!MmXQ!,f_auto,q_auto:good,...)`
— the reference trick shortens the picture, and then the full CDN address sits
in the text anyway, three wrapped lines of it. Her words: *"this is making the
experience unpleasant."* `unwrapImageLinks` in `lib/readable.js` now drops a
link that has no words of its own and holds a picture. A link with text keeps
its address, because then the address is the point.

**A note has no title.** The page lends it the writer's profile line, so the
item saved as **"John Cutler (@cutlefish)"** — who, never what. Her words:
*"i am not sure what is saved."* `PROFILE_TITLE` in `api/extract.js` rejects a
title ending in `(@handle)`, and one that is only the author's name, which
falls through to `firstWords` — the first nine words of the note, which is what
it is about. The same page also listed **"Substack"** as an author beside the
writer; an author that is one of the page's own site names is dropped.

## The fifth way it was wrong: a cookie notice marked up as `<article>` (2026-12-17)

She clipped Arundhati Roy on Equator and got **32 words about cookies**. The
essay is 5,000 words and was in the page the whole time.

**What happened.** `equator.org` marks its cookie notice up as `<article>` and
its essay as `<section class="block-richtext">`. `CONTENT_SELECTORS` lists
`article`, the first match won outright as long as it carried 200 characters,
and a cookie notice carries 230. The essay was never considered.

**The rule this breaks is the one already written down here**: a name is only
ever a hint about a container. It had been applied to `JUNK_PATTERN` and never
to the selectors, which were trusted absolutely.

**What it does now.** Every match for a selector is considered, not just the
first in the document, and a named element has to hold **at least a third as
much prose as the richest container on the page** (`NAMED_SHARE`). A banner
never does — this one held one percent. A real article always does: the wrapper
above it scores a little higher, never three times so. Substack's
`.available-content`, the case the list was built for, is unaffected, and both
of her real clips re-extract identically.

**And the title.** It came back *"Apocalypse Now and Then • EQUATOR"*, because
`cleanTitle` knew `|`, `—`, `–`, `-`, `·` and `:` but not `•`, and because the
site names it compares against held `equator.org` and not `EQUATOR`. Both
fixed: the bullet is a separator, and a host's first label is a name a title
can end with.

**Still missing on that page:** the author and the date. Equator puts neither
in a meta tag or in JSON-LD — "Arundhati Roy" and "15.10.2026" exist only as
text in the page header, outside the article. Reading them would mean guessing
from position, which is the kind of guess this file keeps warning about. She
can type an author in one move; a wrong one is worse than none.

## A Substack note is found by its number (2026-12-26)

She clipped `substack.com/@tessax/note/c-420426188` twice and got a different
note both times. A note's page also holds **the feed, hidden, above the note**,
and replies below it, all marked up the same way. Scoring takes the longest
prose, and the right note is often not the longest.

`noteOnPage` in `lib/readable.js` does not score. The address carries the
note's number and the note's own date links to it, so that link finds the
block. It runs **before** `clean`, keeps the note's own pictures and not the
face beside the name, and takes the writer from the same block. When the link
is not there (a selection of hers), the ordinary search carries on. A note
found this way may be short without the "very little text" warning.

Checked on the real page, as a signed-out browser has it and as the server
fetches it. **Confirmed by her the same day**, signed in, on the live site: the
right note was saved. **Not checked:** a note that quotes another note or a post.

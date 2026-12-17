# The clipper

Built 2026-12-17. `extension/` in this repo, plus the `html` branch of
`api/extract.js` and `takeClip` in `app.js`.

Press the button on anything you are reading and it opens in the library's
write screen with the article in it — tagged, saving as she looks at it, and
left in the time line if she walks away. Her requirement, in her words: *"the
saved content should appear inside the text field, that is, in write view and
if i dont touch it should be saved and appear in time line."*

## Why an extension and not a bookmarklet

A bookmarklet cannot run on Substack: the site sends a Content-Security-Policy
that blocks injected script, and that failure looks exactly like a bug in her
own tool. An extension also reads the page **as she sees it**, which a server
cannot do at all.

That last point is the real argument, and it is bigger than convenience:

- members-only posts, and anything behind a sign-in, are readable here;
- **her own blog is readable here.** `lirazaxelrad.com` answers every automated
  request with a 429 security challenge she turned on deliberately, so the
  server-side extractor cannot see her own writing. The clipper walks past it,
  because it is her browser. **This replaces the Vercel firewall-header plan**
  in `CLAUDE.md` 0a — that work is no longer needed for her own posts.

The cost is that it is Chrome-only on the desktop and does not exist on iOS. The
phone needs a Shortcut on the share sheet, which is separate work.

## Three decisions

**One cleaner, not two.** The extension sends the page's HTML and the library
cleans it with `lib/readable.js` — the same rules, the same tests, the same code
path as a page the server fetched. A cleaner living in the extension would drift
within a month and the same post would save two different ways depending on how
it arrived. This is why `api/extract.js` grew an `html` branch rather than the
clipper growing an extractor.

**The extension holds no account.** It never talks to Supabase and never sees a
token. It writes the capture into the library page's own storage
(`library:clip`) and raises an event; the library tab — already signed in, and
still the only thing in this product that writes to `items` — does the saving.
Signed out, the clip waits in storage until she signs in; `start()` picks it up
after the gate. A test asserts the two halves still agree on the key.

**A selection wins when there is one.** If more than 20 characters are selected,
only that is saved. She first said to drop this — *"selecting parts of text on
substack is very complicated, the text is full of pictures and ads in the
middle"* — and then changed her mind the same minute, which is the right answer:
it costs four lines and it is there on the day she wants it. The page's own
`<head>` is sent with the selection, so a fragment still arrives with its title,
its writer and its date instead of none of them.

## Settled with her, 2026-12-17

| | |
|---|---|
| Images | **Links only.** Nothing is uploaded; the text is what is kept |
| The same page twice | **Not two items.** Matched on `source_url`; it opens the one she has and takes the text again, unless she has worked on it |
| Tagging | **Automatic**, through the recogniser that already runs on every save. Her own Substacks and her blog tag themselves `my-writing` from the address, with no model call |
| The why | **Kept, and a dialog.** Moved to a line, tried, and moved back. See below |

**The why question stays.** It was going to be dropped for clips, on the
grounds that a dialog on every single clip is an interruption. She refused, and
she was right: *"the thing with later is that later never comes."* The why is
what makes this not-bookmarks, and a clip is where it matters most, because
nothing of hers has been written yet.

~~What changed instead is its shape: a line under the text rather than a dialog
laid over the article it asks about.~~ **Tried on her first real clip, the same
day, and withdrawn.** Her verdict on the line: *"it wont stop me and get me to
do anything. let's bring back the pop up."* The dialog is back, unchanged, and
this is now settled twice over.

**The lesson, and it is not a small one: the interruption was the feature.**
Both attempts to soften this question — removing it, then quieting it into a
field — were made on the same instinct, that stopping her is rude. But a
question she can walk past is a question she walks past, and then the item is a
bookmark with no reason attached, which is the thing this product exists not to
be. **Do not soften it a third time.** Anything that makes answering optional
in practice, however polite, makes it never happen.

## Checked, and not

**Checked** against two of her real Substack posts, through the library's own
extractor: title, writer and date correct, 160 and 195 words of clean Hebrew,
and none of `Subscribe`, `Share this post`, `Discussion about this post`,
`Thanks for reading`, `Leave a comment`, `Restack` or the footer anywhere in the
body. The selection path was checked the same way: head plus fragment gives the
real title and author with only the selected sentence as the body.

**Not checked: the extension itself.** `background.js` has never run — it cannot
be loaded outside Chrome, and these tools have no Chrome. It is syntax-checked
and no more. The first run is hers, and the things most likely to be wrong are
the tab handling (finding an open library tab, waiting for a new one to load)
and whether `chrome.scripting` is allowed on the page she tries first.

**Also not checked:** a Substack post with a paywall, anything from a site other
than Substack, and the handover arriving while the library tab is signed out.


## The duplicate check hid a day's work (2026-12-17)

Every extractor fix of that afternoon went live, she clipped the post again,
and reported: *"i dont see any difference"*, then *"the copy is not been saved
at all"*, then — the sentence that solved it — *"it was faster but resulted in
the same thing."*

**Faster** meant nothing had been extracted. The clip matched an item she
already had, so it opened that one: the old text, saved before any of the
fixes, with no network call in the way. Nothing was broken. She was looking at
a copy made an hour earlier and there was nothing on the screen to say so.

Two faults, both mine:

- **The message was a grey line under a thousand words**, where the only thing
  she can see is the top of the screen. It now reads
  `you saved this one already · 27 Nov` and sits beside Back.
- **There was no way out of it.** The one thing she came back for was the page
  as it is now, and the only route to it was deleting the item and clipping
  again, which throws away the reason and the tags with it.

~~A **Capture it again** button in the write head.~~ **Withdrawn within the
hour**, by her: *"this is a bad solution, adding a button just for this use
case."* She is right, and the principle is worth keeping: **a control that
exists for one path is a control she has to learn**, sitting in front of her
every other time.

**What it does instead.** Clipping a page she already has means *this page,
now*, so the text is simply taken again — unless taking it would step on work
of hers, which is either of two things and both are asked plainly: she has
written into the text since it was captured (more than three minutes between
`created_at` and `updated_at`, since an autosave lands within a second of the
capture), or she has highlighted inside it (a highlight is tied to words, and
replacing the words leaves it drawing nothing). Then her copy is kept and the
line says so. The heuristic errs the safe way: a wrong answer keeps her copy,
which is never worse than losing it.

**The lesson is about verifying, not about buttons.** A fix shipped is not a
fix seen. Everything was tested against her real post — reproduced from the
built HTML in the `homepage` project — and all of it was correct, and none of
it reached her, because the path from a fix to her eyes went through a branch
nobody had tested.
\n
## The phone's share sheet (2026-12-17)

Her idea, and the right shape for a phone: *"can we add for the phone (iphone)
option to share to the library? … instead of web clipper, as a way to save
something easily."* On a phone the share sheet **is** the clipper.

**Why it is a Shortcut and not an extension.** iOS gives a web app no way into
the share sheet. The Web Share Target API, which would do exactly this, is
Android-only; Safari supports web extensions but only inside an app from the
App Store, which means Xcode, a paid developer account and a review. A
Shortcut she adds once needs none of that, costs nothing, and appears in the
share sheet of **every** app — Safari, Mail, Messages, Twitter — not just the
browser.

**What it sends: the address, and nothing else.** The Shortcut opens
`…/?clip=<address>`. Her Safari is already signed in to the library, so no
account, token or password travels in that address, and nothing of hers is
written into a URL. The library reads the parameter, clears it from the bar at
once — a reload must not save the same page twice — and refuses anything that
is not `http`/`https`.

**The cost, stated plainly.** There is no page for a Shortcut to read the HTML
from, so the server fetches it, exactly as the library did before the
extension. **The sites the server cannot reach are the same ones as before**:
her own blog, anything behind a login, anything that builds itself in the
browser. On those the write screen says so and she can paste. If that turns out
to matter often, the next step is a Shortcut that runs JavaScript on the page
in Safari and posts the HTML — more moving parts, and only worth it once she
knows which sites actually fail her.

**Both doors now meet in one place.** `receive(url, html)` holds the duplicate
rule and the write screen; the extension calls it with the page's HTML, the
share sheet with nothing but the address.

### The Shortcut: one action

**The first version of these steps had four actions and a URL-encoding step,
and she could not follow them**: *"i did not get the instructions for iphone,
search url where? what is action list?"* The encoding was machinery, not a
decision, and it was there only because the library read `clip` as a proper
query parameter. It now reads everything after `clip=` as the address, encoded
or not, so there is nothing to encode and nothing to explain.

1. Open the **Shortcuts** app and tap **+** (top right).
2. In **Search for apps and actions**, type `open url`, then tap **Open URLs**.
3. Tap the blue **URL** field in that row and type, with no spaces:
   `https://library-beta-beryl.vercel.app/?clip=`
4. With the cursor still at the end, tap **Shortcut Input** in the grey bar
   above the keyboard. (If that bar offers nothing, tap the ⌵ at its right and
   choose **Shortcut Input** from the list.)
5. Tap the shortcut's name at the top → **Rename** → `Save to Library`.
6. Same menu → **Details** → turn on **Show in Share Sheet**. Under *Share
   Sheet Types* leave only **URLs** ticked.
7. **Done**. In Safari: **Share → Save to Library**. If it is not in the list,
   scroll to the bottom, tap **Edit Actions**, and add it.

What the whole thing does: puts her address on the end of the library's and
opens it. That is all a share target is.


### It works, and what the walk-through cost (2026-12-17)

**She built it and shared a page into the library from her phone the same
evening.** The share route is the first thing in this project proven on real
hardware before it was written up as working.

Three things went wrong in the explaining, and none in the code:

- **"What is shortcuts app?"** She had never opened it, and it was not
  installed. Nothing in the instructions said what it was or where it came
  from. An instruction that names an app assumes the app.
- **"Same menu → Details"** does not exist on her iPhone. That dropdown holds
  Rename, Choose Icon, Duplicate, Move, Add to Home Screen, Share — and Details
  is the **ⓘ** in the toolbar at the bottom of the editor. Naming a menu item
  from memory, across iOS versions, is guessing.
- **"In Safari"**, four times over. **She uses Chrome.** It made no difference
  — Chrome on iOS uses the same system share sheet, and her own screenshot of
  that sheet said *◀ Chrome* at the top — but it read as though the whole thing
  had been built for a browser she does not use.

The last one is the one to remember: **her screenshots had already shown
Chrome** at the top of the share sheet and in her Mac's menu bar all day.

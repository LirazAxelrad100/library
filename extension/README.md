# Save to Library

A Chrome extension: press the button on anything you are reading and it opens in
your library's write screen, with the article's text, its writer, its date and
its link — and none of the subscribe boxes, share buttons, comments or
"more from this author" lists.

If you have selected part of the page, it saves only that part.

## Installing it

It is not in the Chrome Web Store and does not need to be.

1. Chrome → `chrome://extensions`
2. Turn on **Developer mode** (top right)
3. **Load unpacked** → choose this `extension` folder
4. Pin it to the toolbar, or use **⌘⇧L**

To stop using it, remove it on the same page. Nothing is left behind.

## What it does, and does not do

It sends the page's HTML to the library, which cleans it with the same rules it
uses for a page it fetched itself — one cleaner, one set of tests, so a page
saves the same way however it arrived.

It never signs in to anything and never sees your account. It hands the capture
to your library tab, which is already signed in and is the only thing that
writes to the database. If you are signed out, the clip waits until you sign in.

Because it reads the page from your own browser, it can save things a server
cannot fetch: members-only posts, pages behind a sign-in, and `lirazaxelrad.com`,
which answers automated requests with a security challenge.

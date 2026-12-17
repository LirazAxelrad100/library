/* Save to Library — the whole extension.
 *
 * Press the button (or Cmd+Shift+L) on anything you are reading, and it opens
 * in your library's write screen with its text already in it: tagged, saved as
 * you look at it, and left in the time line if you walk away.
 *
 * Three decisions are worth knowing before changing anything here.
 *
 * **It sends the page's HTML, not its text.** The cleaning — dropping the
 * subscribe boxes, the share buttons, the comments, the recommendation lists —
 * happens in the library's own `lib/readable.js`, which already does it for
 * pages the server fetches and has tests for every rule it has learned. A
 * second cleaner living out here would drift from that one within a month and
 * the same post would save two different ways depending on how it arrived.
 *
 * **It holds no account.** It never talks to Supabase and never sees a token.
 * It puts the capture into the library page's own storage and lets that page —
 * already signed in, and the only thing in this product that writes to the
 * database — do the saving. Signed out, the clip simply waits until you sign
 * in.
 *
 * **It can read what a server cannot.** That is the point of it being an
 * extension rather than an address pasted into the app: a members-only post, a
 * page behind a sign-in, and her own blog, which answers every automated
 * request with a security challenge, are all readable here and nowhere else.
 */

const LIBRARIES = [
  'https://library-beta-beryl.vercel.app/',
  'http://127.0.0.1:4242/',           // the dev server, when it is running
];

/* Runs inside the page being saved.
 *
 * A selection wins when there is one, because if you have gone to the trouble
 * of selecting, that is what you meant to keep. The page's own <head> is sent
 * with it even then: that is where the title, the writer and the date live, and
 * a bare fragment arrives with none of them.
 */
function grab() {
  const picked = window.getSelection();
  const part = picked && !picked.isCollapsed && picked.toString().trim().length >= 20;
  const head = document.head ? document.head.outerHTML : '';

  if (part) {
    const holder = document.createElement('div');
    for (let i = 0; i < picked.rangeCount; i += 1) {
      holder.appendChild(picked.getRangeAt(i).cloneContents());
    }
    return {
      url: location.href,
      title: document.title,
      html: `<html>${head}<body><article>${holder.innerHTML}</article></body></html>`,
      part: true,
    };
  }

  return {
    url: location.href,
    title: document.title,
    html: document.documentElement.outerHTML,
    part: false,
  };
}

/** Runs inside the library's own page, which is signed in and does the saving. */
function handover(clip) {
  localStorage.setItem('library:clip', JSON.stringify(clip));
  window.dispatchEvent(new Event('library:clip'));
}

/** The library tab, brought forward — or a new one, waited for. */
async function openLibrary() {
  for (const home of LIBRARIES) {
    const [open] = await chrome.tabs.query({ url: `${home}*` });
    if (!open) continue;
    await chrome.tabs.update(open.id, { active: true });
    await chrome.windows.update(open.windowId, { focused: true });
    return open.id;
  }
  const made = await chrome.tabs.create({ url: LIBRARIES[0] });
  await loaded(made.id);
  return made.id;
}

function loaded(tabId) {
  return new Promise((resolve) => {
    chrome.tabs.onUpdated.addListener(function wait(id, info) {
      if (id !== tabId || info.status !== 'complete') return;
      chrome.tabs.onUpdated.removeListener(wait);
      resolve();
    });
  });
}

/* Said on the button itself, because there is nowhere else: a page Chrome will
 * not let an extension read (its own settings, the Web Store, a PDF viewer) is
 * the one failure that looks like nothing happening at all. */
async function complain(note) {
  await chrome.action.setBadgeText({ text: '!' });
  await chrome.action.setTitle({ title: `Save to Library — ${note}` });
  setTimeout(() => {
    chrome.action.setBadgeText({ text: '' });
    chrome.action.setTitle({ title: 'Save to Library' });
  }, 4000);
}

chrome.action.onClicked.addListener(async (tab) => {
  if (!tab || !tab.id) return;
  try {
    const [done] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: grab });
    const clip = done && done.result;
    if (!clip || !clip.html) { await complain('nothing to read on this page'); return; }

    const library = await openLibrary();
    await chrome.scripting.executeScript({
      target: { tabId: library }, func: handover, args: [clip],
    });
  } catch (err) {
    await complain(err && err.message ? err.message : 'this page cannot be read');
  }
});

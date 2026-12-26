/* What she is reading, as the model is given it.
 *
 * `api/summarise.js` and `api/ask.js` both need the thing itself in front of
 * the model, and it comes in two kinds: an article, sent as the text the page
 * already has, and a PDF, sent as a storage path and read here **with her own
 * token**, so row level security decides what may be read. One file, so an
 * article and a PDF cannot drift into being two different features.
 *
 * `check` costs nothing and runs before anything else; `load` may fetch a file.
 */

'use strict';

const { SUPABASE_URL, SUPABASE_ANON_KEY } = require('./supabase.js');

const MAX_BYTES = 5 * 1024 * 1024;  // the upload's own ceiling, in config.js
const MAX_CHARS = 300000;           // an article, not a book: about 50,000 words

/* The article without the addresses of its pictures, which sit at the foot of
 * the body (`withImageRefs` in `api/extract.js`), say nothing and cost money. */
function wordsOf(text) {
  return text
    .replace(/^\[\d+\]: \S+$/gm, '')
    .replace(/!\[([^\]]*)\]\[\d+\]/g, '$1')
    .trim();
}

/** Why this cannot be read, or null. */
function check(sent, user) {
  if (typeof sent.text === 'string') {
    const { length } = wordsOf(sent.text);
    if (!length) return { status: 200, reason: 'there is no text to read' };
    if (length > MAX_CHARS) return { status: 200, reason: 'the text is too long to read in one go' };
    return null;
  }
  const path = String(sent.path || '');
  // Her own folder, and nothing clever: no `..`, no absolute paths, no other
  // person's id. Row level security would refuse anyway; this refuses sooner
  // and says so plainly.
  if (!path || !path.startsWith(`${user.id}/`) || path.includes('..')) {
    return { status: 400, reason: 'that file is not one of yours' };
  }
  return null;
}

/** The content block for the model, or a reason there is none. */
async function load(sent, auth) {
  if (typeof sent.text === 'string') {
    const name = String(sent.title || '').trim().slice(0, 300);
    return {
      block: {
        type: 'text',
        text: `<document title=${JSON.stringify(name)}>\n${wordsOf(sent.text)}\n</document>`,
      },
    };
  }

  // The path is one stored key, so each segment is encoded and the slashes are
  // kept. A file name with a space or a Hebrew letter is ordinary here.
  const encoded = String(sent.path).split('/').map(encodeURIComponent).join('/');
  const file = await fetch(`${SUPABASE_URL}/storage/v1/object/originals/${encoded}`, {
    headers: { apikey: SUPABASE_ANON_KEY, authorization: auth },
  });
  if (!file.ok) {
    return { reason: file.status === 404 ? 'the file is not in storage' : `storage answered ${file.status}` };
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  if (!bytes.length) return { reason: 'the file is empty' };
  if (bytes.length > MAX_BYTES) return { reason: 'the file is too big to read' };
  return {
    block: {
      type: 'document',
      source: { type: 'base64', media_type: 'application/pdf', data: bytes.toString('base64') },
    },
  };
}

module.exports = { check, load };

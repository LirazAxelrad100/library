// Vercel serverless function: a text in, zero or more of her five categories out.
//
// Why this exists, in her words: *"going forward, we want to have a clipper. the
// clipper should be able to recognize my writing, a research, a literature text,
// etc."* and, on tapping the buttons instead, *"no reason for me to do it
// manually."*
//
// **Text matching cannot do this.** The matcher in app.js finds tags whose words
// appear in the text, which works for `buddhism` and `satipatthana` and can never
// work for `research`, `literature` or `work-pm-ai` — a research paper does not
// contain the word "research". That is a limit of the method, not a reason to
// make her type them.
//
// **It is not the clipper's old rules.json.** That was ~370 lines of "if the URL
// contains X, file it under Y", and it *filed*: one folder, chosen before
// anything could be saved. This *proposes*, from a closed set of five she named
// herself, and she edits the answer in one keystroke. Nothing here is required
// and an untagged item stays perfectly normal.
//
// The key lives here and never reaches the browser. Same pattern as the Expenses
// tool's api/scan-receipt.js, which she built first.
// Set LIBRARY_AI_KEY in Vercel -> Project -> Settings -> Environment Variables.

'use strict';

const { SUPABASE_URL, SUPABASE_ANON_KEY } = require('../lib/supabase.js');

// The five she named on 2026-12-16. Closed, and hers: growing this list is her
// decision, never the model's. Keep it in step with HER_CATEGORIES in app.js.
const CATEGORIES = ['buddhism', 'literature', 'research', 'my-writing', 'work-pm-ai'];

// Where she publishes. A page from one of these is her writing as a matter of
// fact, not of judgement, so it never costs a model call and is never wrong.
// Add to this list when she writes somewhere new.
const HER_SITES = [
  'lirazaxelrad.com',                 // her own site, where the blog now lives
  'lirazaxelrad.substack.com',
  'strategyshots.substack.com',
];

const MODEL = 'claude-haiku-5-5';   // picking from five named categories is an
                                    // easy judgement; Sonnet is not needed.
const MAX_CHARS = 6000;             // the opening is enough to say what a thing is
const TIMEOUT_MS = 8000;

const GUIDE = `You are labelling something a person has just saved to her
personal library. Choose which of these categories it belongs to:

- buddhism — dharma talks, suttas, meditation instruction, Buddhist teaching or practice.
- literature — poetry, fiction, memoir, essays read as writing rather than for information.
- research — academic or empirical work: papers, studies, data, literature reviews, reports with methods or findings.
- my-writing — written by Liraz Axelrad herself (her blog, her newsletter, her LinkedIn posts).
- work-pm-ai — product management, product discovery, AI and LLM practice, the craft of her job.

Rules:
- Choose zero, one or several. Several is normal: a Buddhist poem is both buddhism and literature.
- Choose none rather than a weak guess. An untagged item is completely fine, and a wrong label is worse than no label.
- Judge what the text IS, not what it mentions. An article discussing research is not research; a paper reporting a study is.
- Reply with ONLY a raw JSON array of strings from the list above, e.g. ["buddhism","literature"] or []. No prose, no markdown fences.`;

async function signedIn(req) {
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) return false;
  const r = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SUPABASE_ANON_KEY, authorization: auth },
  });
  return r.ok;
}

function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, '').toLowerCase(); }
  catch { return ''; }
}

function hersByAddress(url) {
  const host = hostOf(url);
  return Boolean(host) && HER_SITES.some((h) => host === h || host.endsWith(`.${h}`));
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!(await signedIn(req))) return res.status(401).json({ error: 'Sign in first.' });

  const { title = '', text = '', url = '', author = '', summary = false } = req.body || {};

  // Decided without a model where it can be. Free, instant, and always right.
  const structural = hersByAddress(url) ? ['my-writing'] : [];

  /* Every answer from here carries a `reason`, and a fault carries `fault: true`.
   *
   * This was added on 2026-12-16 after an evening lost to the opposite. The
   * four ways this can come back empty — no key, nothing to read, the service
   * refusing, the model declining — all returned the same silent empty list,
   * so the first time anyone tried to set it up there was no way to tell which
   * one it was. The save still never breaks and she is still never shown an
   * error for an untagged item; `fault` separates "it could not run" from
   * "it ran and chose none", and only the first is worth saying out loud.
   *
   * `reason` is this call's own word, not the item's `why`, which is hers.
   */
  const key = process.env.LIBRARY_AI_KEY;
  if (!key) {
    return res.status(200).json({
      tags: structural, asked: false, fault: true,
      reason: 'no key set on the server',
    });
  }

  const body = `${title}\n\n${String(text).slice(0, MAX_CHARS)}`.trim();
  if (!body) {
    // Not a fault: an image or a PDF has no text yet, and that is expected.
    return res.status(200).json({
      tags: structural, asked: false, reason: 'nothing to read in it',
    });
  }

  const stop = AbortSignal.timeout(TIMEOUT_MS);
  try {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      signal: stop,
      headers: {
        'content-type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 100,
        system: GUIDE,
        messages: [{
          role: 'user',
          /* A summary has to be labelled as one, or the rule above works
           * against it.
           *
           * "Judge what the text IS, not what it mentions" is right for a page
           * and wrong for a summary: a summary of a paper is, read literally,
           * writing *about* a paper, so the model declines `research` and is
           * obeying its instructions while doing it. Found by her on the first
           * PDF she summarised, 2026-12-19. The categories belong to the
           * document; the summary is only how this gets to read it.
           */
          content: `${author ? `Author as given by the page: ${author}\n` : ''}`
            + `${url ? `Address: ${url}\n` : ''}`
            + `${summary ? 'What follows is a SUMMARY of a document she saved, not the document'
              + ' itself. Label the document it describes: if it summarises a research paper,'
              + ' the categories are the paper\'s.\n' : ''}`
            + `\n${body}`,
        }],
      }),
    });

    if (!r.ok) {
      // 401 is the key being wrong, 404 the model name, 429 the rate limit.
      return res.status(200).json({
        tags: structural, asked: true, model: false, fault: true,
        reason: `the model service answered ${r.status}`,
      });
    }

    const data = await r.json();
    const raw = (data?.content || []).map((p) => p.text || '').join('').trim();
    let picked = [];
    let read = true;
    try { picked = JSON.parse(raw); } catch { read = false; }

    // Only ever her five, however the model replies. A label she did not name
    // cannot arrive here by accident or by a prompt in the page it just read.
    const clean = (Array.isArray(picked) ? picked : [])
      .map((t) => String(t).toLowerCase().trim())
      .filter((t) => CATEGORIES.includes(t));

    const tags = [...new Set([...structural, ...clean])];
    if (!read) {
      return res.status(200).json({
        tags, asked: true, model: true, fault: true,
        reason: 'the model replied in a shape this could not read',
      });
    }
    return res.status(200).json({
      tags, asked: true, model: true,
      // Not a fault. Her own instruction to the model is to choose none rather
      // than guess, so an empty list here is the thing working.
      reason: tags.length ? 'tagged' : 'none of the five fitted it',
    });
  } catch (err) {
    // Slow, offline, rate-limited, anything: the save must not care.
    const timedOut = err && err.name === 'TimeoutError';
    return res.status(200).json({
      tags: structural, asked: true, model: false, fault: true,
      reason: timedOut
        ? `the model did not answer within ${TIMEOUT_MS / 1000} seconds`
        : 'the model could not be reached',
    });
  }
};

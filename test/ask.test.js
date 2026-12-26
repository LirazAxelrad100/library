/* The second expensive call, tested without making it.
 *
 * `api/ask.js` answers a question about a PDF in her storage, with the whole
 * conversation so far in front of the model. Every guard it has matters more
 * than any one answer does: it spends money on every turn, it reads a file by a
 * path the browser chose, and it will keep spending for as long as a thread
 * keeps growing. So the network is stubbed and what is checked is the shape of
 * what *would* have gone out, and that nothing goes out at all when it should
 * not.
 *
 * Nothing here calls Anthropic or Supabase. `npm test` costs nothing and needs
 * no key, which is the only way a test of this is worth keeping.
 *
 * The guards it shares with `api/summarise.js` are tested again rather than
 * trusted: they are the same guards by hand, not the same code, and the day one
 * of the two is changed alone is the day this earns its place.
 */

const test = require('node:test');
const assert = require('node:assert');

const handler = require('../api/ask.js');

const USER = '11111111-2222-3333-4444-555555555555';
const MINE = `${USER}/item-paper.pdf`;

function fakeRes() {
  const res = { code: 0, body: null };
  res.status = (c) => { res.code = c; return res; };
  res.json = (b) => { res.body = b; return res; };
  return res;
}

function stubFetch(plan, sent) {
  global.fetch = async (url, init = {}) => {
    sent.push({ url: String(url), init });
    if (String(url).includes('/auth/v1/user')) return plan.user;
    if (String(url).includes('/storage/v1/object/')) return plan.file;
    return plan.model;
  };
}

const okUser = { ok: true, json: async () => ({ id: USER, email: 'her@example.com' }) };
const okFile = {
  ok: true,
  arrayBuffer: async () => new TextEncoder().encode('%PDF-1.4 pretend').buffer,
};
const okModel = {
  ok: true,
  json: async () => ({
    content: [
      { type: 'thinking', thinking: '' },
      { type: 'text', text: 'It says so on page four.' },
    ],
  }),
};

const ONE_QUESTION = [{ role: 'user', text: 'What does it say about attention?' }];

function req(extra = {}) {
  return {
    method: 'POST',
    headers: { authorization: 'Bearer her-token' },
    body: { path: MINE, turns: ONE_QUESTION },
    ...extra,
  };
}

/** What was sent to the model, parsed. */
function modelBody(sent) {
  const call = sent.find((c) => c.url.includes('api.anthropic.com'));
  return call ? JSON.parse(call.init.body) : null;
}

const realFetch = global.fetch;
const realKey = process.env.LIBRARY_AI_KEY;
test.afterEach(() => {
  global.fetch = realFetch;
  if (realKey === undefined) delete process.env.LIBRARY_AI_KEY;
  else process.env.LIBRARY_AI_KEY = realKey;
});

// ------------------------------------------------------------- who she is

test('a GET is refused', async () => {
  const res = fakeRes();
  await handler({ method: 'GET', headers: {} }, res);
  assert.equal(res.code, 405);
});

test('no token, no call', async () => {
  const sent = [];
  stubFetch({}, sent);
  const res = fakeRes();
  await handler(req({ headers: {} }), res);
  assert.equal(res.code, 401);
  assert.equal(sent.length, 0, 'nothing should be asked before she is known');
});

test('a token the server does not recognise is refused', async () => {
  const sent = [];
  stubFetch({ user: { ok: false, json: async () => ({}) } }, sent);
  const res = fakeRes();
  await handler(req(), res);
  assert.equal(res.code, 401);
});

// --------------------------------------------------------- whose file it is

test("another person's folder is refused, and nothing is read", async () => {
  const sent = [];
  stubFetch({ user: okUser }, sent);
  const res = fakeRes();
  await handler(req({ body: { path: 'someone-else/secret.pdf', turns: ONE_QUESTION } }), res);
  assert.equal(res.code, 400);
  assert.match(res.body.reason, /not one of yours/);
  assert.ok(!sent.some((c) => c.url.includes('/storage/')), 'no file should be fetched');
});

test('a path climbing out of her folder is refused', async () => {
  const sent = [];
  stubFetch({ user: okUser }, sent);
  const res = fakeRes();
  await handler(req({ body: { path: `${USER}/../other/secret.pdf`, turns: ONE_QUESTION } }), res);
  assert.equal(res.code, 400);
  assert.ok(!sent.some((c) => c.url.includes('/storage/')));
});

// ------------------------------------------------- what counts as a question

/* The conversation is checked before the file is fetched, and that order is
 * the point: fetching a 5MB PDF to then discover there was no question in the
 * request is the one mistake here that costs something and achieves nothing. */
test('an empty conversation is refused before the file is read', async () => {
  const sent = [];
  stubFetch({ user: okUser }, sent);
  const res = fakeRes();
  await handler(req({ body: { path: MINE, turns: [] } }), res);
  assert.equal(res.code, 400);
  assert.match(res.body.reason, /no question/);
  assert.ok(!sent.some((c) => c.url.includes('/storage/')), 'nothing should be fetched');
});

test('a conversation that is not a list is refused', async () => {
  const sent = [];
  stubFetch({ user: okUser }, sent);
  const res = fakeRes();
  await handler(req({ body: { path: MINE, turns: 'what does it say?' } }), res);
  assert.equal(res.code, 400);
});

test('a conversation ending in an answer is refused', async () => {
  const sent = [];
  stubFetch({ user: okUser }, sent);
  const res = fakeRes();
  await handler(req({ body: { path: MINE, turns: [
    { role: 'user', text: 'What is it?' },
    { role: 'assistant', text: 'A paper.' },
  ] } }), res);
  assert.equal(res.code, 400);
  assert.match(res.body.reason, /no question at the end/);
});

test('an empty message in the middle is refused', async () => {
  const sent = [];
  stubFetch({ user: okUser }, sent);
  const res = fakeRes();
  await handler(req({ body: { path: MINE, turns: [
    { role: 'user', text: 'What is it?' },
    { role: 'assistant', text: '   ' },
    { role: 'user', text: 'And page four?' },
  ] } }), res);
  assert.equal(res.code, 400);
});

/* The ceiling, and the reason for it: every turn re-sends the whole PDF, so a
 * runaway thread keeps spending for as long as it runs. The browser stops at
 * the same number; this stops it again, because the browser is not the only
 * thing that can call this. */
test('a runaway conversation is refused, and costs nothing', async () => {
  const sent = [];
  stubFetch({ user: okUser }, sent);
  const turns = [];
  for (let i = 0; i < 21; i += 1) {
    turns.push({ role: i % 2 ? 'assistant' : 'user', text: `turn ${i}` });
  }
  turns.push({ role: 'user', text: 'one more' });
  const res = fakeRes();
  await handler(req({ body: { path: MINE, turns } }), res);
  assert.equal(res.code, 400);
  assert.match(res.body.reason, /too long/);
  assert.ok(!sent.some((c) => c.url.includes('api.anthropic.com')), 'the model should never be asked');
});

test('a question longer than a question is refused', async () => {
  const sent = [];
  stubFetch({ user: okUser }, sent);
  const res = fakeRes();
  await handler(req({ body: { path: MINE, turns: [{ role: 'user', text: 'x'.repeat(2001) }] } }), res);
  assert.equal(res.code, 400);
  assert.match(res.body.reason, /too long/);
});

// ------------------------------------------------------------- the key

test('no key on the server says so, and asks the model nothing', async () => {
  delete process.env.LIBRARY_AI_KEY;
  const sent = [];
  stubFetch({ user: okUser, file: okFile }, sent);
  const res = fakeRes();
  await handler(req(), res);
  assert.equal(res.code, 200);
  assert.equal(res.body.fault, true);
  assert.match(res.body.reason, /no key/);
  assert.ok(!sent.some((c) => c.url.includes('api.anthropic.com')));
});

// --------------------------------------------------- what reaches the model

test('the document goes first, carries a cache marker, and the thread follows it', async () => {
  process.env.LIBRARY_AI_KEY = 'test-key';
  const sent = [];
  stubFetch({ user: okUser, file: okFile, model: okModel }, sent);
  const res = fakeRes();
  await handler(req({ body: {
    path: MINE,
    turns: [
      { role: 'user', text: 'What is it?' },
      { role: 'assistant', text: 'A paper about attention.' },
      { role: 'user', text: 'And what does page four say?' },
    ],
  } }), res);

  assert.equal(res.code, 200);
  assert.equal(res.body.text, 'It says so on page four.');

  const body = modelBody(sent);
  assert.equal(body.messages.length, 3, 'one message per turn');

  const first = body.messages[0];
  assert.equal(first.role, 'user');
  assert.equal(first.content[0].type, 'document', 'the paper comes before the question');
  /* Without this the fifth question costs what the first did, and the feature
   * is not worth having. It is the one line that makes a conversation about a
   * whole document affordable. */
  assert.deepEqual(first.content[0].cache_control, { type: 'ephemeral' },
    'the document must be cached between turns');
  assert.match(first.content[1].text, /What is it\?$/);

  assert.equal(body.messages[1].role, 'assistant');
  assert.equal(body.messages[1].content, 'A paper about attention.');
  assert.equal(body.messages[2].role, 'user');
  assert.equal(body.messages[2].content, 'And what does page four say?');

  // The document appears once. Sending it again per turn would defeat the cache
  // and pay for the same pages several times in one request.
  const docs = JSON.stringify(body.messages).match(/"type":"document"/g) || [];
  assert.equal(docs.length, 1);
});

/* "The same context" is not only the paper: by the time she asks anything there
 * is a summary she has read and often a reason she saved it, and both say what
 * she is holding the document *for*. */
test('her summary and her reason are put in front of the first question', async () => {
  process.env.LIBRARY_AI_KEY = 'test-key';
  const sent = [];
  stubFetch({ user: okUser, file: okFile, model: okModel }, sent);
  const res = fakeRes();
  await handler(req({ body: {
    path: MINE,
    summary: 'A paper arguing that attention is all you need.',
    why: 'Because everyone keeps citing it.',
    turns: ONE_QUESTION,
  } }), res);

  const text = modelBody(sent).messages[0].content[1].text;
  assert.match(text, /attention is all you need/);
  assert.match(text, /everyone keeps citing it/);
  assert.ok(text.endsWith('What does it say about attention?'),
    'her question is the last thing the model reads');
});

test('no summary and no reason sends the question by itself', async () => {
  process.env.LIBRARY_AI_KEY = 'test-key';
  const sent = [];
  stubFetch({ user: okUser, file: okFile, model: okModel }, sent);
  const res = fakeRes();
  await handler(req(), res);
  assert.equal(modelBody(sent).messages[0].content[1].text,
    'What does it say about attention?');
});

test('it asks the cheaper model', async () => {
  process.env.LIBRARY_AI_KEY = 'test-key';
  const sent = [];
  stubFetch({ user: okUser, file: okFile, model: okModel }, sent);
  await handler(req(), fakeRes());
  assert.match(modelBody(sent).model, /sonnet/,
    'the summary earns Opus; a follow-up question does not');
});

// ------------------------------------------------------------- the faults

test('a missing file is reported as a missing file', async () => {
  process.env.LIBRARY_AI_KEY = 'test-key';
  const sent = [];
  stubFetch({ user: okUser, file: { ok: false, status: 404 }, model: okModel }, sent);
  const res = fakeRes();
  await handler(req(), res);
  assert.equal(res.body.fault, true);
  assert.match(res.body.reason, /not in storage/);
});

test('an empty file is reported, and the model is not asked', async () => {
  process.env.LIBRARY_AI_KEY = 'test-key';
  const sent = [];
  stubFetch({
    user: okUser,
    file: { ok: true, arrayBuffer: async () => new ArrayBuffer(0) },
    model: okModel,
  }, sent);
  const res = fakeRes();
  await handler(req(), res);
  assert.equal(res.body.fault, true);
  assert.match(res.body.reason, /empty/);
  assert.ok(!sent.some((c) => c.url.includes('api.anthropic.com')));
});

test('a refusal from the model service is reported with its status', async () => {
  process.env.LIBRARY_AI_KEY = 'test-key';
  const sent = [];
  stubFetch({ user: okUser, file: okFile, model: { ok: false, status: 429 } }, sent);
  const res = fakeRes();
  await handler(req(), res);
  assert.equal(res.body.fault, true);
  assert.match(res.body.reason, /429/);
});

test('an answer of nothing is a fault, not an empty answer', async () => {
  process.env.LIBRARY_AI_KEY = 'test-key';
  const sent = [];
  stubFetch({
    user: okUser,
    file: okFile,
    model: { ok: true, json: async () => ({ content: [{ type: 'thinking', thinking: '' }] }) },
  }, sent);
  const res = fakeRes();
  await handler(req(), res);
  assert.equal(res.body.fault, true);
  assert.match(res.body.reason, /sent nothing back/);
});

/* A file name with a space or a Hebrew letter is ordinary here, and a path is
 * one stored key: every segment is encoded and the slashes are kept. */
test('a Hebrew file name is fetched at the right address', async () => {
  process.env.LIBRARY_AI_KEY = 'test-key';
  const sent = [];
  stubFetch({ user: okUser, file: okFile, model: okModel }, sent);
  await handler(req({ body: { path: `${USER}/המאמר שלי.pdf`, turns: ONE_QUESTION } }), fakeRes());
  const call = sent.find((c) => c.url.includes('/storage/'));
  assert.ok(call.url.endsWith(`/originals/${USER}/${encodeURIComponent('המאמר שלי.pdf')}`));
});

// ------------------------------------------------------ an article, not a file

test('an article is asked about from its text, cached, with no file fetched', async () => {
  process.env.LIBRARY_AI_KEY = 'test-key';
  const sent = [];
  stubFetch({ user: okUser, model: okModel }, sent);
  const res = fakeRes();
  await handler(req({ body: { title: 'On attention', text: 'The words.', turns: ONE_QUESTION } }), res);
  assert.equal(res.body.text, 'It says so on page four.');
  assert.ok(!sent.some((c) => c.url.includes('/storage/')));
  const [doc, question] = modelBody(sent).messages[0].content;
  assert.ok(doc.text.includes('The words.') && doc.text.includes('On attention'));
  assert.deepEqual(doc.cache_control, { type: 'ephemeral' });
  assert.equal(question.text, 'What does it say about attention?');
});

test('a long answer does not end the conversation', async () => {
  process.env.LIBRARY_AI_KEY = 'test-key';
  const sent = [];
  stubFetch({ user: okUser, file: okFile, model: okModel }, sent);
  const res = fakeRes();
  await handler(req({ body: { path: MINE, turns: [
    { role: 'user', text: 'What is it?' },
    { role: 'assistant', text: 'x'.repeat(5000) },
    { role: 'user', text: 'And then?' },
  ] } }), res);
  assert.equal(res.body.text, 'It says so on page four.');
});

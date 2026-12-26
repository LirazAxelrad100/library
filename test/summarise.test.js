/* The one expensive call in the app, tested without making it.
 *
 * `api/summarise.js` reads a PDF out of her storage and asks a model what it
 * says. Every one of its guards matters more than the summary does: it spends
 * money, it reads a file, and it writes into the field she writes in. So the
 * network is stubbed and what is checked is the shape of what would have gone
 * out, and that nothing goes out at all when it should not.
 *
 * Nothing here calls Anthropic or Supabase. `npm test` costs nothing and needs
 * no key, which is the only way a test of this is worth keeping.
 */

const test = require('node:test');
const assert = require('node:assert');

const handler = require('../api/summarise.js');

const USER = '11111111-2222-3333-4444-555555555555';
const MINE = `${USER}/item-paper.pdf`;

/** A stand-in for Vercel's `res`, which only has to remember what it was told. */
function fakeRes() {
  const res = { code: 0, body: null };
  res.status = (c) => { res.code = c; return res; };
  res.json = (b) => { res.body = b; return res; };
  return res;
}

/* The three calls this makes, in order: who is signed in, the file, the model.
 * `plan` says what each should answer; `sent` collects what was asked. */
function stubFetch(plan, sent) {
  global.fetch = async (url, init = {}) => {
    sent.push({ url: String(url), init });
    if (String(url).includes('/auth/v1/user')) return plan.user;
    if (String(url).includes('/storage/v1/object/')) return plan.file;
    return plan.model;
  };
}

const okUser = {
  ok: true,
  json: async () => ({ id: USER, email: 'her@example.com' }),
};
const okFile = {
  ok: true,
  arrayBuffer: async () => new TextEncoder().encode('%PDF-1.4 pretend').buffer,
};
const okModel = {
  ok: true,
  json: async () => ({
    content: [
      { type: 'thinking', thinking: '' },
      { type: 'text', text: 'It is a paper about attention.' },
    ],
  }),
};

function req(extra = {}) {
  return {
    method: 'POST',
    headers: { authorization: 'Bearer her-token' },
    body: { path: MINE },
    ...extra,
  };
}

const realFetch = global.fetch;
const realKey = process.env.LIBRARY_AI_KEY;
test.afterEach(() => {
  global.fetch = realFetch;
  if (realKey === undefined) delete process.env.LIBRARY_AI_KEY;
  else process.env.LIBRARY_AI_KEY = realKey;
});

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

/* The guard that matters most: this reads a file by path, and the path comes
 * from the browser. Row level security would refuse someone else's folder
 * anyway; this refuses it before a single byte is fetched, and says why. */
test("another person's folder is refused, and nothing is read", async () => {
  const sent = [];
  stubFetch({ user: okUser }, sent);
  const res = fakeRes();
  await handler(req({ body: { path: 'someone-else/secret.pdf' } }), res);
  assert.equal(res.code, 400);
  assert.match(res.body.reason, /not one of yours/);
  assert.ok(!sent.some((c) => c.url.includes('/storage/')), 'no file should be fetched');
});

test('a path climbing out of her folder is refused', async () => {
  const sent = [];
  stubFetch({ user: okUser }, sent);
  const res = fakeRes();
  await handler(req({ body: { path: `${USER}/../other/secret.pdf` } }), res);
  assert.equal(res.code, 400);
  assert.ok(!sent.some((c) => c.url.includes('/storage/')));
});

test('no key on the server says so, and asks the model nothing', async () => {
  delete process.env.LIBRARY_AI_KEY;
  const sent = [];
  stubFetch({ user: okUser, file: okFile }, sent);
  const res = fakeRes();
  await handler(req(), res);
  assert.equal(res.body.fault, true);
  assert.match(res.body.reason, /no key/);
  assert.ok(!sent.some((c) => c.url.includes('anthropic')));
});

test('a file that is not there is reported as that, not as a model problem', async () => {
  process.env.LIBRARY_AI_KEY = 'test-key';
  const sent = [];
  stubFetch({ user: okUser, file: { ok: false, status: 404 } }, sent);
  const res = fakeRes();
  await handler(req(), res);
  assert.equal(res.body.fault, true);
  assert.match(res.body.reason, /not in storage/);
});

test('the summary comes back as text', async () => {
  process.env.LIBRARY_AI_KEY = 'test-key';
  const sent = [];
  stubFetch({ user: okUser, file: okFile, model: okModel }, sent);
  const res = fakeRes();
  await handler(req(), res);
  assert.equal(res.body.text, 'It is a paper about attention.');
  assert.equal(res.body.fault, undefined);
});

/* What actually goes to the model. The document must come before the question —
 * the API reads a request in order, and asking before showing is asking about
 * nothing — and the base64 must be one unbroken string. */
test('the request carries the PDF before the question, as unbroken base64', async () => {
  process.env.LIBRARY_AI_KEY = 'test-key';
  const sent = [];
  stubFetch({ user: okUser, file: okFile, model: okModel }, sent);
  await handler(req(), fakeRes());

  const call = sent.find((c) => c.url.includes('anthropic'));
  assert.ok(call, 'the model should have been asked');
  const body = JSON.parse(call.init.body);

  const content = body.messages[0].content;
  assert.equal(content[0].type, 'document');
  assert.equal(content[0].source.media_type, 'application/pdf');
  assert.equal(content[1].type, 'text');
  assert.ok(!/\s/.test(content[0].source.data), 'base64 must have no newlines');
  assert.equal(
    Buffer.from(content[0].source.data, 'base64').toString(),
    '%PDF-1.4 pretend',
  );
  assert.equal(call.init.headers['x-api-key'], 'test-key');
});

/* Her own token, never a key of ours: the file is read as her, so Supabase
 * decides, exactly as it does in the browser. */
test('the file is fetched with her token', async () => {
  process.env.LIBRARY_AI_KEY = 'test-key';
  const sent = [];
  stubFetch({ user: okUser, file: okFile, model: okModel }, sent);
  await handler(req(), fakeRes());

  const call = sent.find((c) => c.url.includes('/storage/'));
  assert.equal(call.init.headers.authorization, 'Bearer her-token');
  assert.ok(call.url.includes('/originals/'));
});

test('a model that answers with an error is reported, not thrown', async () => {
  process.env.LIBRARY_AI_KEY = 'test-key';
  stubFetch({ user: okUser, file: okFile, model: { ok: false, status: 429 } }, []);
  const res = fakeRes();
  await handler(req(), res);
  assert.equal(res.body.fault, true);
  assert.match(res.body.reason, /429/);
});

test('an empty answer is a fault, not an empty summary', async () => {
  process.env.LIBRARY_AI_KEY = 'test-key';
  stubFetch({
    user: okUser,
    file: okFile,
    model: { ok: true, json: async () => ({ content: [{ type: 'thinking', thinking: '' }] }) },
  }, []);
  const res = fakeRes();
  await handler(req(), res);
  assert.equal(res.body.fault, true);
  assert.equal(res.body.text, undefined);
});

/* A file name with a space or a Hebrew letter is ordinary here, and the path is
 * one stored key: each segment is encoded, the slashes are kept. */
test('a file name with a space and Hebrew is fetched at the right address', async () => {
  process.env.LIBRARY_AI_KEY = 'test-key';
  const sent = [];
  stubFetch({ user: okUser, file: okFile, model: okModel }, sent);
  await handler(req({ body: { path: `${USER}/item-מאמר חדש.pdf` } }), fakeRes());

  const call = sent.find((c) => c.url.includes('/storage/'));
  assert.ok(call.url.endsWith(`/originals/${USER}/${encodeURIComponent('item-מאמר חדש.pdf')}`));
  assert.ok(!call.url.includes(' '), 'the address must not carry a raw space');
});

/* An article is sent as its own text, from the page she is reading. */
test('an article is read from its text, and no file is fetched', async () => {
  process.env.LIBRARY_AI_KEY = 'test-key';
  const sent = [];
  stubFetch({ user: okUser, model: okModel }, sent);
  const res = fakeRes();
  await handler(req({
    body: { title: 'On attention', text: 'The words.\n\n![a chart][1]\n\n[1]: https://x.test/pic.png' },
  }), res);
  assert.equal(res.body.text, 'It is a paper about attention.');
  assert.ok(!sent.some((c) => c.url.includes('/storage/')));

  const { content } = JSON.parse(sent.find((c) => c.url.includes('anthropic')).init.body).messages[0];
  assert.ok(content[0].text.includes('The words.') && content[0].text.includes('On attention'));
  assert.ok(!content[0].text.includes('pic.png'), 'picture addresses are not worth paying for');
  assert.equal(content[1].text, 'Summarise this document.');
  const { system } = JSON.parse(sent.find((c) => c.url.includes('anthropic')).init.body);
  assert.match(system, /120 words/, 'an article gets the short summary');
});

test('an empty or enormous text never reaches the model', async () => {
  process.env.LIBRARY_AI_KEY = 'test-key';
  for (const text of ['  ', 'x'.repeat(300001)]) {
    const sent = [];
    stubFetch({ user: okUser }, sent);
    const res = fakeRes();
    await handler(req({ body: { text } }), res);
    assert.equal(res.body.fault, true);
    assert.ok(!sent.some((c) => c.url.includes('anthropic')));
  }
});

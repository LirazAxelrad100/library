/* The tagger, tested without asking the model anything.
 *
 * Only the parts that are decided here rather than by Claude: whether it asks
 * at all, and what it says when it does. The judgement itself cannot be tested
 * this way and is not the thing that has gone wrong — twice now the bug has
 * been in what reached the model, not in what the model made of it.
 */

const test = require('node:test');
const assert = require('node:assert');

const handler = require('../api/categorise.js');

const USER_OK = { ok: true, json: async () => ({ id: 'user' }) };

function fakeRes() {
  const res = { code: 0, body: null };
  res.status = (c) => { res.code = c; return res; };
  res.json = (b) => { res.body = b; return res; };
  return res;
}

function stubFetch(model, sent) {
  global.fetch = async (url, init = {}) => {
    sent.push({ url: String(url), init });
    if (String(url).includes('/auth/v1/user')) return USER_OK;
    return model;
  };
}

const saysResearch = {
  ok: true,
  json: async () => ({ content: [{ type: 'text', text: '["research"]' }] }),
};

const realFetch = global.fetch;
const realKey = process.env.LIBRARY_AI_KEY;
test.afterEach(() => {
  global.fetch = realFetch;
  if (realKey === undefined) delete process.env.LIBRARY_AI_KEY;
  else process.env.LIBRARY_AI_KEY = realKey;
});

function req(body) {
  return { method: 'POST', headers: { authorization: 'Bearer her-token' }, body };
}

function askedWith(sent) {
  const call = sent.find((c) => c.url.includes('anthropic'));
  return call ? JSON.parse(call.init.body).messages[0].content : null;
}

/* The bug she found on her first summarised PDF. "Judge what the text IS, not
 * what it mentions" is right for a page and wrong for a summary: a summary of a
 * paper is writing *about* a paper, so the model declines `research` while
 * obeying its instructions. The text has to say which it is. */
test('a summary is labelled as one, so the paper is what gets judged', async () => {
  process.env.LIBRARY_AI_KEY = 'test-key';
  const sent = [];
  stubFetch(saysResearch, sent);
  await handler(req({ title: 'A paper', text: 'It argues that...', summary: true }), fakeRes());

  const asked = askedWith(sent);
  assert.match(asked, /SUMMARY of a document/);
  assert.match(asked, /the categories are the paper/);
});

test('an ordinary page is not labelled a summary', async () => {
  process.env.LIBRARY_AI_KEY = 'test-key';
  const sent = [];
  stubFetch(saysResearch, sent);
  await handler(req({ title: 'A page', text: 'Some words.' }), fakeRes());

  const asked = askedWith(sent);
  assert.ok(!/SUMMARY/.test(asked), 'nothing should claim this is a summary');
});

test('the answer is kept to her five, whatever comes back', async () => {
  process.env.LIBRARY_AI_KEY = 'test-key';
  stubFetch({
    ok: true,
    // A category she never named, and one she did.
    json: async () => ({ content: [{ type: 'text', text: '["research","finance"]' }] }),
  }, []);
  const res = fakeRes();
  await handler(req({ title: 'A paper', text: 'Methods and findings.' }), res);
  assert.deepEqual(res.body.tags, ['research']);
});

test('her own sites are her writing without asking anyone', async () => {
  delete process.env.LIBRARY_AI_KEY;          // not even a key is needed for this
  const sent = [];
  stubFetch(saysResearch, sent);
  const res = fakeRes();
  await handler(req({ title: 'A post', text: '', url: 'https://lirazaxelrad.com/a-post' }), res);
  assert.deepEqual(res.body.tags, ['my-writing']);
  assert.ok(!sent.some((c) => c.url.includes('anthropic')));
});

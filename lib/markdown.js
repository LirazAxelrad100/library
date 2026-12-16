// Tree in, Markdown out.
//
// Markdown and not HTML because the snapshot has to stay readable and diffable
// for years, and because highlights anchor into text — the less markup between
// me and the words, the more durable a highlight is.

const { textOf } = require('./html.js');

const BLOCK = new Set([
  'address', 'article', 'aside', 'blockquote', 'div', 'dl', 'dd', 'dt',
  'fieldset', 'figcaption', 'figure', 'footer', 'h1', 'h2', 'h3', 'h4', 'h5',
  'h6', 'header', 'hr', 'li', 'main', 'nav', 'ol', 'p', 'pre', 'section',
  'table', 'tbody', 'td', 'tfoot', 'th', 'thead', 'tr', 'ul',
]);

function escape(text) {
  // Only what would otherwise change meaning at the start of a line, plus the
  // inline markers. Over-escaping makes a snapshot unpleasant to read.
  return text
    .replace(/([\\`*_[\]])/g, '\\$1')
    .replace(/^(\s*)([#>+-])/gm, '$1\\$2')
    .replace(/^(\s*)(\d+)\./gm, '$1$2\\.');
}

function collapse(text) {
  return text.replace(/[ \t\r\n]+/g, ' ');
}

function absolute(value, base) {
  if (!value) return '';
  try { return new URL(value, base).href; } catch { return value; }
}

function renderChildren(node, ctx) {
  let out = '';
  for (const child of node.children || []) out += render(child, ctx);
  return out;
}

function renderList(node, ctx) {
  const ordered = node.tag === 'ol';
  let index = Number(node.attrs?.start) || 1;
  const lines = [];
  for (const li of node.children || []) {
    if (li.tag !== 'li') continue;
    const marker = ordered ? `${index++}. ` : '- ';
    const body = renderChildren(li, { ...ctx, depth: ctx.depth + 1 }).trim();
    if (!body) continue;
    const pad = ' '.repeat(marker.length);
    lines.push(marker + body.split('\n').join(`\n${pad}`));
  }
  if (!lines.length) return '';
  const indent = '  '.repeat(ctx.depth);
  return `\n\n${lines.map((l) => indent + l).join('\n')}\n\n`;
}

function renderTable(node, ctx) {
  const rows = [];
  for (const tr of findRows(node)) {
    const cells = (tr.children || [])
      .filter((c) => c.tag === 'td' || c.tag === 'th')
      .map((c) => collapse(renderChildren(c, ctx)).trim().replace(/\|/g, '\\|'));
    if (cells.length) rows.push(cells);
  }
  if (!rows.length) return '';
  const width = Math.max(...rows.map((r) => r.length));
  const pad = (r) => [...r, ...Array(width - r.length).fill('')];
  const [head, ...body] = rows;
  const lines = [
    `| ${pad(head).join(' | ')} |`,
    `| ${Array(width).fill('---').join(' | ')} |`,
    ...body.map((r) => `| ${pad(r).join(' | ')} |`),
  ];
  return `\n\n${lines.join('\n')}\n\n`;
}

function findRows(node, out = []) {
  for (const child of node.children || []) {
    if (child.tag === 'tr') out.push(child);
    else if (child.tag) findRows(child, out);
  }
  return out;
}

function render(node, ctx) {
  if (node.text !== undefined) {
    return ctx.raw ? node.text : escape(collapse(node.text));
  }

  const tag = node.tag;

  switch (tag) {
    case 'br': return '  \n';
    case 'hr': return '\n\n---\n\n';

    case 'h1': case 'h2': case 'h3': case 'h4': case 'h5': case 'h6': {
      /* `escape` guards a leading `1.` because it would otherwise start an
       * ordered list. After `### ` it cannot, and the backslash is then just
       * something she has to read past — "### 1\. Crying at work". Numbered
       * subheadings are common enough to be worth the two lines. */
      const text = collapse(renderChildren(node, ctx)).trim().replace(/^(\d+)\\\./, '$1.');
      return text ? `\n\n${'#'.repeat(Number(tag[1]))} ${text}\n\n` : '';
    }

    case 'p': {
      const text = renderChildren(node, ctx).trim();
      return text ? `\n\n${text}\n\n` : '';
    }

    case 'strong': case 'b': {
      const text = renderChildren(node, ctx).trim();
      return text ? `**${text}**` : '';
    }
    case 'em': case 'i': {
      const text = renderChildren(node, ctx).trim();
      return text ? `*${text}*` : '';
    }
    case 'del': case 's': {
      const text = renderChildren(node, ctx).trim();
      return text ? `~~${text}~~` : '';
    }

    case 'code': {
      if (node.parent?.tag === 'pre') return renderChildren(node, { ...ctx, raw: true });
      const text = collapse(textOf(node)).trim();
      return text ? `\`${text}\`` : '';
    }

    case 'pre': {
      const text = renderChildren(node, { ...ctx, raw: true }).replace(/\n+$/, '');
      return text.trim() ? `\n\n\`\`\`\n${text}\n\`\`\`\n\n` : '';
    }

    case 'blockquote': {
      const text = renderChildren(node, ctx).trim();
      if (!text) return '';
      return `\n\n${text.split('\n').map((l) => (l ? `> ${l}` : '>')).join('\n')}\n\n`;
    }

    case 'a': {
      const text = renderChildren(node, ctx).trim();
      const href = absolute(node.attrs?.href, ctx.base);
      if (!text) return '';
      if (!href || href.startsWith('javascript:')) return text;
      return `[${text}](${href})`;
    }

    case 'img': {
      const src = absolute(node.attrs?.src || node.attrs?.['data-src'], ctx.base);
      if (!src) return '';
      const alt = collapse(node.attrs?.alt || '').trim();
      return `\n\n![${alt}](${src})\n\n`;
    }

    case 'ul': case 'ol': return renderList(node, ctx);
    case 'table': return renderTable(node, ctx);
    case 'figcaption': {
      const text = collapse(renderChildren(node, ctx)).trim();
      return text ? `\n\n*${text}*\n\n` : '';
    }

    default: {
      const inner = renderChildren(node, ctx);
      return BLOCK.has(tag) ? `\n\n${inner.trim()}\n\n` : inner;
    }
  }
}

/** Tidy the assembled markdown: no runaway blank lines, no trailing spaces. */
function tidy(markdown) {
  return markdown
    .replace(/ /g, ' ')
    .split('\n')
    .map((line) => line.replace(/[ \t]+$/, (m) => (m === '  ' ? '  ' : '')))
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function toMarkdown(element, base = '') {
  return tidy(renderChildren(element, { depth: 0, raw: false, base }));
}

module.exports = { toMarkdown, tidy, escape };

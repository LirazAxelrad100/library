/* Frontmatter — the small YAML block at the top of an Obsidian note.
 *
 * This is not a YAML parser and must not become one. It handles exactly the
 * shapes the vault actually contains, which were counted before this was
 * written (272 notes, 20 distinct keys):
 *
 *   title: "Google Keep"          quoted scalar
 *   created: 2026-08-16           bare scalar
 *   author:                       present but empty
 *   tags: [ai, learning, pm]      inline list
 *   tags:                         block list
 *     - "clippings"
 *   related: [[pm-skills-marketplace]]        a wiki link
 *   related: [[one]], [[two]]                 several
 *
 * Anything it does not recognise is kept as a plain string rather than guessed
 * at, because a wrong value silently written into the library is worse than a
 * raw one.
 */

'use strict';

/** Strip one layer of matching quotes, if there is one. */
function unquote(raw) {
  const value = String(raw).trim();
  if (value.length >= 2
    && ((value[0] === '"' && value.endsWith('"'))
      || (value[0] === "'" && value.endsWith("'")))) {
    return value.slice(1, -1);
  }
  return value;
}

/** Split `a, b, "c, d"` without breaking on the comma inside the quotes. */
function splitList(raw) {
  const out = [];
  let current = '';
  let quote = '';
  let depth = 0;
  for (const ch of String(raw)) {
    if (quote) {
      if (ch === quote) quote = '';
      else current += ch;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if (ch === '[') { depth += 1; current += ch; continue; }
    if (ch === ']') { depth -= 1; current += ch; continue; }
    if (ch === ',' && depth <= 0) { out.push(current); current = ''; continue; }
    current += ch;
  }
  out.push(current);
  return out.map((s) => s.trim()).filter(Boolean);
}

function parseValue(raw) {
  const value = String(raw).trim();
  if (!value) return null;

  // An inline list, but not a wiki link: `[[x]]` starts with two brackets.
  if (value.startsWith('[') && !value.startsWith('[[') && value.endsWith(']')) {
    return splitList(value.slice(1, -1)).map(unquote);
  }
  // One or more wiki links on the value line.
  if (value.startsWith('[[')) {
    const links = value.match(/\[\[[^\]]+\]\]/g);
    if (links) return links.length === 1 ? links[0] : links;
  }
  return unquote(value);
}

/**
 * Pull the frontmatter off a note.
 * Always returns a body, even when there is no frontmatter at all.
 */
function splitFrontmatter(text) {
  const source = String(text ?? '').replace(/^﻿/, '').replace(/\r\n/g, '\n');
  const data = {};

  if (!source.startsWith('---\n')) return { data, body: source };

  const end = source.indexOf('\n---', 3);
  if (end === -1) return { data, body: source };   // unterminated: treat as body

  const block = source.slice(4, end).split('\n');
  const body = source.slice(end + 4).replace(/^\n/, '');

  let key = null;
  for (const line of block) {
    const listItem = /^\s*-\s+(.*)$/.exec(line);
    if (listItem && key) {
      const value = parseValue(listItem[1]);
      if (value === null) continue;
      const existing = data[key];
      if (Array.isArray(existing)) existing.push(value);
      else data[key] = existing === null || existing === undefined || existing === ''
        ? [value]
        : [existing, value];
      continue;
    }

    const pair = /^([A-Za-z_][\w -]*)\s*:\s*(.*)$/.exec(line);
    if (!pair) continue;
    key = pair[1].trim();
    data[key] = parseValue(pair[2]);
  }

  return { data, body };
}

/** Always an array of strings, whatever shape the key held. */
function asList(value) {
  if (value === null || value === undefined || value === '') return [];
  return (Array.isArray(value) ? value : [value])
    .flat()
    .map((v) => String(v).trim())
    .filter(Boolean);
}

/**
 * A date Postgres will accept in a `date` column, or null.
 * The vault holds `2026-08-16`, full ISO timestamps, and a few blanks.
 */
function asDate(value) {
  const text = String(value ?? '').trim();
  if (!text) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(text);
  if (!match) return null;
  const [, y, m, d] = match;
  const probe = new Date(`${y}-${m}-${d}T00:00:00Z`);
  if (Number.isNaN(probe.getTime())) return null;
  if (probe.getUTCMonth() + 1 !== Number(m) || probe.getUTCDate() !== Number(d)) return null;
  return `${y}-${m}-${d}`;
}

module.exports = { splitFrontmatter, asList, asDate, parseValue, splitList, unquote };

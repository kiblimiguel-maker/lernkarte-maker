// Derived presentation data only; card records and their order stay untouched.
function groupBy(records, key) {
  const groups = new Map();
  for (const item of records) {
    if (!groups.has(item[key])) groups.set(item[key], []);
    groups.get(item[key]).push(item);
  }
  return groups;
}

export const libraryCardsBySet = cards => groupBy(cards, 'setId');

// The workspace appends or replaces collections on changes of membership.
// Record edits keep the same objects, so text, scores and positions stay live.
// Weak keys let old libraries disappear on sign-out without a global reset.
function indexByCollection(build) {
  const cache = new WeakMap();
  return records => {
    let entry = cache.get(records);
    if (entry?.length !== records.length) {
      entry = { length: records.length, index: build(records) };
      cache.set(records, entry);
    }
    return entry.index;
  };
}
export const recordsById = indexByCollection(items => new Map(items.map(item => [item.id, item])));
export const recordsBySubject = indexByCollection(items => groupBy(items, 'subjectId'));
export const cardsByDeck = indexByCollection(libraryCardsBySet);

const searchSpellings = { '’': "'", '‘': "'", 'ʼ': "'", œ: 'oe', æ: 'ae', ß: 'ss' };
function searchable(value) {
  const text = String(value || '');
  if (!/[^\x00-\x7f]/.test(text)) return text.toLowerCase();
  const folded = text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
  return /[’‘ʼœæß]/u.test(folded)
    ? folded.replace(/[’‘ʼœæß]/gu, char => searchSpellings[char])
    : folded;
}
const searchWords = query => searchable(query).split(/\s+/).filter(Boolean);
const cardTextCache = new WeakMap();

// Return a short, escaped excerpt around the first occurrence of each search
// word. Never treat user input as a pattern or slice the escaped HTML.
export function createSearchPreview(query, escape) {
  const words = [...new Set(searchWords(query))];
  return (value, limit = Infinity, matchesOnly = false) => {
    const text = String(value ?? '').normalize('NFC');
    const folded = searchable(text);
    const hits = [];
    for (const word of words) {
      const start = folded.indexOf(word);
      if (start >= 0) hits.push({ start, end: start + word.length });
    }
    if (!hits.length && matchesOnly) return '';
    hits.sort((a, b) => a.start - b.start);
    // In 'cœur' both positions of 'oe' refer to the same letter. Map only
    // through the last match and skip expensive normalisation for ASCII.
    if (hits.length && folded.length !== text.length) {
      const last = hits.reduce((max, hit) => Math.max(max, hit.end), 0);
      const positions = new Uint32Array(last);
      let offset = 0;
      for (let i = 0; i < text.length && offset < last; i++) {
        if (text.charCodeAt(i) < 128) {
          positions[offset++] = i;
          continue;
        }
        const char = String.fromCodePoint(text.codePointAt(i));
        const size = searchable(char).length;
        positions.fill(i, offset, offset + size);
        offset += size;
        i += char.length - 1;
      }
      for (const hit of hits) {
        hit.start = positions[hit.start];
        const end = positions[hit.end - 1];
        hit.end = end + (text.codePointAt(end) > 0xffff ? 2 : 1);
      }
    }
    let from = Math.max(0, Math.min(text.length - limit, (hits[0]?.start ?? 0) - 24));
    // An excerpt boundary may land inside a two-unit character.
    if (/[\uDC00-\uDFFF]/.test(text[from])) from--;
    let to = Math.min(text.length, from + limit);
    if (/[\uDC00-\uDFFF]/.test(text[to])) to++;
    let markup = from ? '…' : '';
    for (const { start, end } of hits) {
      if (start >= to || end <= from) continue;
      markup += escape(text.slice(from, start)) + '<mark>' + escape(text.slice(Math.max(from, start), Math.min(end, to))) + '</mark>';
      from = end;
    }
    return markup + escape(text.slice(from, to)) + (to < text.length ? '…' : '');
  };
}

// Cards can be edited in place. Cache the normalised text only while the
// four source fields still match; discarded records can be garbage-collected.
function matchesCard(card, words) {
  let entry = cardTextCache.get(card);
  const { front, back, frontExampleSentence, backExampleSentence } = card;
  if (!entry || entry.front !== front || entry.back !== back ||
      entry.frontExampleSentence !== frontExampleSentence || entry.backExampleSentence !== backExampleSentence) {
    entry = { front, back, frontExampleSentence, backExampleSentence,
      text: searchable([front, back, frontExampleSentence, backExampleSentence].join(' ')) };
    cardTextCache.set(card, entry);
  }
  for (const word of words) if (!entry.text.includes(word)) return false;
  return true;
}

// Search the current library scope without changing saved order or ownership.
// Parent names are searchable so a stack can be found by its filing location.
export function searchLibrary(library, query, { subjectId = null, folderId = null, setIds = null, limit = 100 } = {}) {
  const words = searchWords(query);
  if (!words.length) return { subjects: [], folders: [], sets: [], cards: [], total: 0 };
  const subjects = new Map(library.subjects.map(item => [item.id, item]));
  const folders = new Map(library.folders.map(item => [item.id, item]));
  const recentIds = setIds ? new Set(setIds) : null;
  const withinFolder = new Set();
  if (folderId) {
    const children = new Map();
    for (const item of library.folders) {
      if (!children.has(item.parentId)) children.set(item.parentId, []);
      children.get(item.parentId).push(item.id);
    }
    const pending = [folderId];
    while (pending.length) {
      const current = pending.pop();
      if (withinFolder.has(current)) continue;
      withinFolder.add(current);
      pending.push(...(children.get(current) || []));
    }
  }
  // Siblings share the same path. Keep this cache local to a single query
  // so renames and moves never need invalidation.
  const paths = new Map();
  const location = (item, parentId) => {
    const subjectName = subjects.get(item.subjectId)?.name || '';
    let parent = folders.get(parentId);
    if (!parent || parent.subjectId !== item.subjectId) return subjectName;
    if (paths.has(parentId)) return paths.get(parentId);
    const names = [], seen = new Set();
    while (parent && parent.subjectId === item.subjectId && !seen.has(parent.id)) {
      seen.add(parent.id);names.unshift(parent.name);parent = folders.get(parent.parentId);
    }
    if (subjectName) names.unshift(subjectName);
    const path = names.join(' / ');
    paths.set(parentId, path);
    return path;
  };
  const matches = (item, path) => {
    const value = searchable(`${item.name || ''} ${path}`);
    return words.every(word => value.includes(word));
  };
  const foundSubjects = !subjectId && !folderId && !recentIds
    ? library.subjects.filter(item => matches(item, '')).map(item => ({ item, path: 'Bibliothek' })) : [];
  const foundFolders = !recentIds ? library.folders.filter(item =>
    (!subjectId || item.subjectId === subjectId) && (!folderId || item.id !== folderId && withinFolder.has(item.id))
  ).map(item => ({ item, path: location(item, item.parentId) })).filter(({ item, path }) => matches(item, path)) : [];
  const parents = new Map(), foundSets = [];
  for (const item of library.sets) {
    if ((subjectId && item.subjectId !== subjectId) || (folderId && !withinFolder.has(item.folderId)) ||
        (recentIds && !recentIds.has(item.id))) continue;
    const path = location(item, item.folderId);
    const entry = { item, path };
    parents.set(item.id, entry);
    if (matches(item, path)) foundSets.push(entry);
  }
  let remaining = Math.max(1, Number.isFinite(limit) ? Math.floor(limit) : 100);
  const take = items => { const selected = items.slice(0, remaining);remaining -= selected.length;return selected; };
  const results = { subjects: take(foundSubjects), folders: take(foundFolders), sets: take(foundSets), cards: [],
    total: foundSubjects.length + foundFolders.length + foundSets.length };
  for (const card of library.cards || []) {
    const parent = parents.get(card.setId);
    if (!parent || !matchesCard(card, words)) continue;
    results.total++;
    if (results.cards.length < remaining) {
      results.cards.push({ item: card, path: [parent.path, parent.item.name].filter(Boolean).join(' / ') });
    }
  }
  return results;
}

export function cardListPage(cards, query = '', limit = 100) {
  const words = searchWords(query);
  const count = Math.max(1, Number.isFinite(limit) ? Math.floor(limit) : 100);
  if (!words.length) return { cards: cards.slice(0, count), total: cards.length };
  const page = [];
  let total = 0;
  for (const card of cards) {
    if (!matchesCard(card, words)) continue;
    total++;
    if (page.length < count) page.push(card);
  }
  return { cards: page, total };
}

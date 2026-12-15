import assert from 'node:assert/strict';
import { cardListPage, libraryCardsBySet, searchLibrary, createSearchPreview, recordsById, recordsBySubject, cardsByDeck } from './library-view.mjs';
{
  const preview = createSearchPreview("coeur strasse theatre", text => text.replaceAll('<', '&lt;'));
  assert.equal(preview("Mon cœur, Straße et théâtre"), "Mon <mark>cœur</mark>, <mark>Straße</mark> et <mark>théâtre</mark>");
  assert.equal(preview("<em>the\u0301a\u0302tre</em>"), "&lt;em><mark>théâtre</mark>&lt;/em>");
  assert.equal(preview("Sans exemple", 100, true), "");
  assert.equal(createSearchPreview("📚", String)("Straße 📚"), "Straße <mark>📚</mark>");
  assert.equal(preview("abc📚def", 4), "abc📚…");
  assert.match(preview('abc '.repeat(80) + "théâtre", 50), /^….+<mark>théâtre<\/mark>$/);
}
const cards = Array.from({ length: 50000 }, (_, index) => ({ id: String(index), setId: index % 2 ? 'a' : 'b', front: `Begriff ${index}`, back: 'un château', backExampleSentence: 'À côté du musée.' }));
{
  const first = { id: 'a', subjectId: 'fr', setId: 'v', front: 'a' };
  const list = [first];
  const initial = cardsByDeck(list);
  assert.equal(cardsByDeck(list), initial);
  assert.equal(recordsById(list).get(first.id), first);
  first.front = 'b';
  assert.equal(cardsByDeck(list).get('v')[0].front, 'b');
  list.push({ ...first, id: 'b' });
  assert.equal(cardsByDeck(list).get('v').length, 2);
  assert.equal(recordsById(list).get('b'), list[1]);
  assert.deepEqual(recordsBySubject(list).get('fr'), list);
  const moved = list.map(item => ({ ...item, subjectId: 'de' }));
  assert.equal(recordsBySubject(moved).has('fr'), false);
  assert.equal(recordsById(moved).get('a').subjectId, 'de');
}
const snapshot = JSON.stringify(cards.slice(0, 5));
const groups = libraryCardsBySet(cards);
assert.equal(groups.get('a').length, 25000);
assert.equal(groups.get('b').length, 25000);
assert.equal(groups.get('a')[0], cards[1]);
assert.equal(groups.get('a')[1], cards[3]);
assert.equal(cardListPage(cards).cards.length, 100);
assert.equal(cardListPage(cards, 'CHATEAU musee').total, 50000);
assert.equal(cardListPage(cards, 'Begriff 49999').cards[0].id, '49999');
assert.equal(cardListPage(cards, 'absent').total, 0);
assert.deepEqual(cardListPage([], 'test'), { cards: [], total: 0 });
assert.equal(cardListPage(cards, '', 200).cards[199].id, '199');
assert.equal(JSON.stringify(cards.slice(0, 5)), snapshot);

const library = {
  subjects: [{ id: 'fr', name: 'Français', description: 'Vocabulaire' }, { id: 'science', name: 'Biologie' }],
  folders: [
    { id: 'unit', subjectId: 'fr', name: 'Unité 1' },
    { id: 'grammar', subjectId: 'fr', parentId: 'unit', name: 'Grammaire' },
    { id: 'outside', subjectId: 'fr', name: 'Unité 2' },
    { id: 'cells', subjectId: 'science', name: 'Zellen' }
  ],
  sets: [
    { id: 'loose', subjectId: 'fr', name: 'Grundwortschatz', description: 'Häuser und Gebäude' },
    { id: 'deep', subjectId: 'fr', folderId: 'grammar', name: 'Verbes', description: 'Présent' },
    { id: 'nested', subjectId: 'fr', folderId: 'unit', name: 'Begriffe' },
    { id: 'other', subjectId: 'fr', folderId: 'outside', name: 'Verbes' },
    { id: 'science-set', subjectId: 'science', folderId: 'cells', name: 'Verben der Forschung' }
  ]
};
const originalLibrary = structuredClone(library);
const ids = entries => entries.map(({ item }) => item.id);
assert.deepEqual(searchLibrary(library, ''), { subjects: [], folders: [], sets: [], cards: [], total: 0 });
assert.deepEqual(ids(searchLibrary(library, 'FRANCAIS').subjects), ['fr']);
assert.equal(searchLibrary(library, 'vocabulaire').total, 0, 'legacy subject descriptions are excluded from search');
assert.equal(searchLibrary(library, 'gebaude').total, 0, 'legacy stack descriptions are excluded from search');
assert.deepEqual(ids(searchLibrary(library, 'francais grammaire verbes').sets), ['deep'], 'query words can match the name and full location');
assert.deepEqual(ids(searchLibrary(library, 'verbes', { subjectId: 'fr' }).sets), ['deep', 'other'], 'subject search includes nested sets but excludes other subjects');
assert.deepEqual(ids(searchLibrary(library, 'verbes', { subjectId: 'fr', folderId: 'unit' }).sets), ['deep'], 'folder search covers its descendants without escaping the branch');
assert.deepEqual(ids(searchLibrary(library, 'grammaire', { subjectId: 'fr', folderId: 'unit' }).folders), ['grammar']);
assert.equal(searchLibrary(library, 'unite', { subjectId: 'fr', folderId: 'unit' }).folders.length, 1, 'the current folder is not its own child result');
assert.equal(searchLibrary(library, 'verbes absent').total, 0, 'all words must match');
assert.deepEqual(ids(searchLibrary(library, 'verbes', { setIds: ['other'] }).sets), ['other'], 'recent search is restricted to its actual set IDs');
assert.deepEqual(ids(searchLibrary(library, 'verbes', { folderId: 'missing' }).sets), [], 'missing scopes do not expose unrelated contents');
assert.equal(searchLibrary(library, 'francais', { limit: 1 }).total, 8, 'bounded output retains an exact total');
assert.equal(searchLibrary(library, 'francais', { limit: 1 }).subjects.length, 1);
assert.equal(searchLibrary(library, 'francais', { limit: 1 }).sets.length, 0);
assert.deepEqual(library, originalLibrary, 'search never modifies records, sort order or parent relationships');

const twoSubjects = { ...library, cards: [
  { id:'one', setId:'deep', front:'anziehen', back:'vêtir', backExampleSentence:'Elle se vêt pour sortir.' },
  { id:'two', setId:'other', front:'das Kleid', back:'le vêtement', frontExampleSentence:'Ein Kleid wie im Märchen.' },
  { id:'three', setId:'science-set', front:'Gewand', back:'vêtement' },
  { id:'orphan', setId:'deleted', front:'vêtir', back:'' }
] };
const spellingCard = { id:'spelling', setId:'deep', front:'Straße', back:'C’est un cœur', backExampleSentence:'À lʼécole.' };
const spellingLibrary = { ...library, cards:[spellingCard] };
for (const query of ["c'est", 'coeur', 'STRASSE', "l'ecole"]) {
  assert.deepEqual(cardListPage([spellingCard], query).cards, [spellingCard]);
  assert.deepEqual(ids(searchLibrary(spellingLibrary, query, { subjectId:'fr' }).cards), ['spelling']);
}
assert.equal(spellingCard.back, 'C’est un cœur');
const verb = searchLibrary(twoSubjects, 'VETIR');
assert.deepEqual(ids(verb.cards), ['one']);
assert.equal(verb.cards[0].path, 'Français / Unité 1 / Grammaire / Verbes');
assert.deepEqual(ids(searchLibrary(twoSubjects, 'elle sortir').cards), ['one'], 'Find example sentences on the back.');
assert.deepEqual(ids(searchLibrary(twoSubjects, 'marchen').cards), ['two'], 'Find example sentences on the front.');
assert.deepEqual(ids(searchLibrary(twoSubjects, 'vet', { subjectId:'fr', folderId:'unit' }).cards), ['one']);
assert.deepEqual(ids(searchLibrary(twoSubjects, 'vet', { setIds:['science-set'] }).cards), ['three']);
assert.equal(searchLibrary(twoSubjects, 'vet', { limit:1 }).total, 3);
assert.equal(searchLibrary(twoSubjects, 'vet', { limit:1 }).cards.length, 1);
twoSubjects.cards[0].back = 'porter';
assert.equal(searchLibrary(twoSubjects, 'vetir').total, 0, 'An in-place edit immediately removes outdated matches.');
assert.deepEqual(ids(searchLibrary(twoSubjects, 'porter').cards), ['one']);
const bigDecks = { subjects:[], folders:[], sets:[{ id:'a', name:'Erster Stapel' },{ id:'b', name:'Zweiter Stapel' }], cards };
assert.equal(searchLibrary(bigDecks, 'chateau').cards.length, 100);
assert.equal(searchLibrary(bigDecks, 'chateau').total, 50000);
assert.equal(searchLibrary(bigDecks, 'Begriff 49999').cards[0].item.id,'49999');

const cyclic = { subjects: library.subjects, folders: [{ id: 'a', subjectId: 'fr', name: 'A', parentId: 'b' }, { id: 'b', subjectId: 'fr', name: 'B', parentId: 'a' }], sets: [{ id: 'cycle', subjectId: 'fr', folderId: 'a', name: 'Cycle' }] };
assert.deepEqual(ids(searchLibrary(cyclic, 'cycle', { subjectId: 'fr', folderId: 'a' }).sets), ['cycle'], 'malformed parent cycles terminate safely');
const largeLibrary = { subjects: [{ id: 'large', name: 'Sammlung' }], folders: [], sets: Array.from({ length: 10000 }, (_, index) => ({ id: `set-${index}`, name: `Stapel ${index}`, subjectId: 'large' })) };
const largeResult = searchLibrary(largeLibrary, 'sammlung');
assert.equal(largeResult.total, 10001);
assert.equal(largeResult.subjects.length + largeResult.sets.length, 100, 'large libraries produce bounded result markup');
assert.deepEqual(ids(searchLibrary(largeLibrary, 'stapel 9999').sets), ['set-9999'], 'search reaches records beyond the rendered first page');

console.log('Library view checks passed: bounded rendering, contextual name/location search, nested scopes, accent-insensitive card search, exact counts and unchanged data.');

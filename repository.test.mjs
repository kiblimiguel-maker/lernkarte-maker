import { applyFixtureCardChanges } from './scripts/card-write-fixture.mjs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { normalizeLibrary, reorderLibraryItems, moveLibraryItem, getLibrarySiblings, updateCardAnswer } = createRequire(import.meta.url)('./model.js');
import { libraryFromRows, toLibraryRows, claimLegacyCache, createLibraryLoadGuard, createLibraryWriter, createPendingRecovery, deriveRecentStudySets, mergePendingLibrary, deleteStaleRows, LIBRARY_STORAGE_KEY, LEGACY_MIGRATION_KEY, readAllRows, readLibraryRows, userLibraryCacheKey, userLibraryPendingKey } from './repository-core.mjs';

const rows = Array.from({ length: 50_251 }, (_, index) => ({ id: `card-${index}` }));
const ranges = [];
const query = {
  async range(start, end) {
    ranges.push([start, end]);
    return { data: rows.slice(start, end + 1), error: null };
  }
};
assert.equal((await readAllRows(query, 500)).length, 50_251);
assert.deepEqual(ranges.slice(0, 3), [[0, 499], [500, 999], [1000, 1499]]);
assert.deepEqual(ranges.at(-1), [50_000, 50_499]);
assert.equal(ranges.length, 101);
await assert.rejects(readAllRows({ range: async () => ({ data: null, error: new Error('query failed') }) }), /query failed/);
await assert.rejects(readAllRows(query, 0), RangeError);
await assert.rejects(readAllRows({ range: async () => ({ data: null, error: null }) }), /nicht gelesen/);

let remainingRows = Array.from({ length: 6 }, (_, index) => ({ id: `card-${index}`, data: { id: `card-${index}` } }));
const cursors = [];
const keyedReadClient = {
  from(table) {
    assert.equal(table, 'cards');
    let after;
    return {
      select(columns) { assert.equal(columns, 'id,set_id,data'); return this; },
      eq(key, owner) { assert.equal(key, 'user_id'); assert.equal(owner, 'owner-a'); return this; },
      order(key, options) { assert.equal(key, 'id'); assert.deepEqual(options, { ascending: true }); return this; },
      gt(key, value) { assert.equal(key, 'id'); after = value; return this; },
      async range(start, end) {
        assert.deepEqual([start, end], [0, 2]);
        cursors.push(after);
        const data = remainingRows.filter(row => after === undefined || row.id > after).slice(0, 3);
        if (after === undefined) remainingRows = remainingRows.slice(1); // Another tab deletes an earlier record between pages.
        return { data, error: null };
      }
    };
  }
};
assert.deepEqual((await readLibraryRows(keyedReadClient, 'cards', 'owner-a', 3)).map(row => row.id),
  ['card-0', 'card-1', 'card-2', 'card-3', 'card-4', 'card-5']);
assert.deepEqual(cursors, [undefined, 'card-2', 'card-5'], 'a cursor advances without skipping rows when an earlier record is deleted');
{
  const guard = createLibraryLoadGuard();
  const ticket = guard.begin();
  const before = cursors.length;
  const loading = readLibraryRows(keyedReadClient, 'cards', 'owner-a', 3, () => guard.assertCurrent(ticket));
  guard.reset();
  await assert.rejects(loading, { code: 'STALE_LIBRARY_LOAD' });
  assert.equal(cursors.length - before, 1, 'a sign-out during the first page stops subsequent reads');
}
await assert.rejects(readLibraryRows({
  from() { return { select() { return this; }, eq() { return this; }, order() { return this; }, async range() { return { data: [{ id: 'bad', data: null }] }; } }; }
}, 'cards', 'owner-a'), /unvollständigen Serverantwort/);

// PostgreSQL clears folder_id when a folder disappears, including decks
// another device added since the deletion started. The JSON can still be stale.
const historyRows = Array.from({ length: 30 }, (_, i) => ({
  id: String(i).padStart(2, '0'),
  data: { id: String(i).padStart(2, '0'), setId: 'vocab', completedAt: new Date(1000 * (i + 1)).toISOString() }
}));
const duplicateSessions = ['older-z', 'newer-a'].map((id, i) => ({
  id, data: { id, setId: 'vocab', startedAt: new Date(1000 * (i + 31)).toISOString(), cardIds: ['card'], results: [null], index: 0 }
}));
const readBack = libraryFromRows({
  subjects: [{ id: 'fr', data: { id: 'fr' } }],
  folders: [],
  sets: [{ id: 'vocab', subject_id: 'fr', folder_id: null, data: { id: 'wrong-json-id', folderId: 'removed', subjectId: 'stale', name: 'Vokabeln' } }],
  cards: [{ id: 'card', data: { id: 'card', setId: 'vocab' } }],
  study_sessions: duplicateSessions.toReversed(),
  study_history: historyRows
});
assert.deepEqual(readBack.sets[0], { id: 'vocab', subjectId: 'fr', folderId: null, name: 'Vokabeln' });
assert.equal(readBack.studySessions.vocab.id, 'newer-a', 'duplicate saved sessions resolve by start time, never lexicographic UUID');
assert.equal(readBack.studyHistory[0].id, '29', 'subsequent trimming drops the oldest completed round');
const completedRow = { ...duplicateSessions[1], data: { ...duplicateSessions[1].data, completedAt: new Date(45000).toISOString() } };
const futureSession = { id: 'later', data: { ...duplicateSessions[0].data, id: 'later', startedAt: new Date(42000).toISOString() } };
function reloadAfterRound(sessions) {
  return libraryFromRows({ study_sessions: sessions, study_history: [completedRow] }).studySessions;
}
assert.equal(reloadAfterRound(duplicateSessions).vocab, undefined, 'an older duplicate cannot return after the newer round completed');
assert.equal(reloadAfterRound([...duplicateSessions, futureSession]).vocab.id, 'later', 'a new concurrent round survives even if it began before the previous round finished');

const existing = Array.from({ length: 1201 }, (_, index) => ({ id: `old-${index}` }));
const deleteBatches = [];
const mockClient = {
  from() {
    return {
      select() { return this; },
      delete() { return this; },
      eq() { return this; },
      order() { return this; },
      async range(start, end) { return { data: existing.slice(start, end + 1), error: null }; },
      in(column, ids) { deleteBatches.push({ column, ids }); return Promise.resolve({ error: null }); }
    };
  }
};
assert.equal(await deleteStaleRows(mockClient, 'cards', 'account-a', ['old-1199', 'old-1200']), 1199);
assert.deepEqual(deleteBatches.map(batch => batch.ids.length), [...Array(23).fill(50), 49], 'bound the length of delete filters in the URL');
assert.equal(deleteBatches.flatMap(batch => batch.ids).includes('old-1199'), false);
assert.equal(deleteBatches.flatMap(batch => batch.ids).includes('old-1200'), false);

const values = new Map();
const storage = {
  get length() { return values.size; },
  key: i => [...values.keys()][i],
  getItem: key => values.get(key) ?? null,
  setItem: (key, value) => values.set(key, value),
  removeItem: key => values.delete(key)
};
const oldLibrary = { cards: [{ id: 'private-card' }] };
values.set(LIBRARY_STORAGE_KEY, JSON.stringify(oldLibrary));
let persistedFor = null;
const firstAccount = await claimLegacyCache({
  legacyRaw: storage.getItem(LIBRARY_STORAGE_KEY),
  migrationOwner: null,
  hasRemote: false,
  remote: { cards: [] },
  normalize: value => value,
  persist: async (library, userId) => { persistedFor = { library, userId }; },
  userId: 'account-a',
  storage
});
assert.equal(firstAccount.imported, true);
assert.deepEqual(persistedFor, { library: oldLibrary, userId: 'account-a' });
assert.equal(storage.getItem(LEGACY_MIGRATION_KEY), 'account-a');
assert.equal(storage.getItem(LIBRARY_STORAGE_KEY), null);
assert.deepEqual(JSON.parse(storage.getItem(userLibraryCacheKey('account-a'))), oldLibrary);

const secondAccount = await claimLegacyCache({
  legacyRaw: JSON.stringify(oldLibrary),
  migrationOwner: storage.getItem(LEGACY_MIGRATION_KEY),
  hasRemote: false,
  remote: { cards: [] },
  normalize: value => value,
  persist: async () => assert.fail('A second account must never import the legacy cache'),
  userId: 'account-b',
  storage
});
assert.equal(secondAccount.imported, false);
assert.deepEqual(secondAccount.library, { cards: [] });
assert.notEqual(userLibraryCacheKey('account-a'), userLibraryCacheKey('account-b'));

const existingAccountRemote = { cards: [{ id: 'remote-card' }] };
const cacheClaim = await claimLegacyCache({
  legacyRaw: 'stale legacy data',
  migrationOwner: null,
  hasRemote: true,
  remote: existingAccountRemote,
  normalize: () => assert.fail('An existing remote library takes precedence over the old cache'),
  persist: async () => assert.fail('Existing remote data must not be overwritten'),
  userId: 'account-c',
  storage
});
assert.equal(cacheClaim.imported, false);
assert.deepEqual(cacheClaim.library, existingAccountRemote);
assert.equal(storage.getItem(LEGACY_MIGRATION_KEY), 'account-c');

const quotaStorage = {
  getItem: key => values.get(key) ?? null,
  setItem: (key, value) => { if (key !== LIBRARY_STORAGE_KEY) throw new Error('storage is full'); values.set(key, value); },
  removeItem: key => values.delete(key)
};
values.set(LIBRARY_STORAGE_KEY, JSON.stringify(oldLibrary));
const originalWarn = console.warn;
console.warn = () => {};
try {
  await claimLegacyCache({
    legacyRaw: quotaStorage.getItem(LIBRARY_STORAGE_KEY), migrationOwner: null, hasRemote: true,
    remote: existingAccountRemote, normalize: value => value, persist: async () => {}, userId: 'account-e', storage: quotaStorage
  });
} finally {
  console.warn = originalWarn;
}
assert.equal(quotaStorage.getItem(LIBRARY_STORAGE_KEY), null, 'a full cache still removes the globally shared legacy value');

values.set(LIBRARY_STORAGE_KEY, '{broken');
await assert.rejects(claimLegacyCache({
  legacyRaw: storage.getItem(LIBRARY_STORAGE_KEY), migrationOwner: null, hasRemote: false,
  remote: { cards: [] }, normalize: value => value, persist: async () => {}, userId: 'account-d', storage
}), /Lokale Bibliothek ist beschädigt/);
assert.equal(storage.getItem(LIBRARY_STORAGE_KEY), '{broken', 'a corrupt legacy cache is left untouched for recovery');

const sortable = normalizeLibrary({
  subjects: [{ id: 'a-subject', name: 'French' }, { id: 'z-subject', name: 'Math' }],
  folders: [
    { id: 'a-folder', subjectId: 'a-subject', parentId: null },
    { id: 'z-folder', subjectId: 'a-subject', parentId: null },
    { id: 'child-a', subjectId: 'a-subject', parentId: 'a-folder' },
    { id: 'child-z', subjectId: 'a-subject', parentId: 'a-folder' }
  ],
  sets: [{ id: 'a-set', subjectId: 'a-subject', folderId: 'a-folder' }, { id: 'z-set', subjectId: 'a-subject', folderId: 'a-folder' }],
  cards: [{ id: 'card', setId: 'a-set', front: 'un livre', back: 'ein Buch', attemptCount: 2, correctCount: 2 }]
});
reorderLibraryItems(sortable, { type: 'subject', id: 'z-subject', targetId: 'a-subject' });
reorderLibraryItems(sortable, { type: 'folder', id: 'z-folder', targetId: 'a-folder' });
reorderLibraryItems(sortable, { type: 'folder', id: 'child-z', targetId: 'child-a' });
reorderLibraryItems(sortable, { type: 'set', id: 'z-set', targetId: 'a-set' });
const persisted = Object.fromEntries(['subjects', 'folders', 'sets', 'cards'].map(table => [table,
  JSON.parse(JSON.stringify(toLibraryRows(table, sortable, 'owner-a'))).sort((a, b) => a.id.localeCompare(b.id))
]));
for (const table of Object.keys(persisted)) assert.ok(persisted[table].every(row => row.user_id === 'owner-a'), 'all persisted rows explicitly belong to the signed-in account');
assert.equal(persisted.folders.find(row => row.id === 'child-a').subject_id, 'a-subject');
assert.equal(persisted.folders.find(row => row.id === 'child-a').data.parentId, 'a-folder', 'nested relationships survive the real repository row encoding');
assert.equal(persisted.sets.find(row => row.id === 'a-set').folder_id, 'a-folder');
const restoredOrder = normalizeLibrary(Object.fromEntries(Object.entries(persisted).map(([table, rows]) => [table, rows.map(row => row.data)])));
assert.deepEqual(restoredOrder.subjects.map(item => item.id), ['z-subject', 'a-subject']);
assert.deepEqual(getLibrarySiblings(restoredOrder, 'folder', 'a-folder').map(item => item.id), ['z-folder', 'a-folder']);
assert.deepEqual(getLibrarySiblings(restoredOrder, 'folder', 'child-a').map(item => item.id), ['child-z', 'child-a']);
assert.deepEqual(restoredOrder.sets.map(item => item.id), ['z-set', 'a-set']);
assert.deepEqual(restoredOrder.cards, sortable.cards, 'saving display order never alters learning content or progress');
const otherOwnerRows = toLibraryRows('subjects', { subjects: [{ id: 'a-subject', name: 'Other account', position: 0 }] }, 'owner-b');
assert.equal(otherOwnerRows[0].user_id, 'owner-b');
assert.equal(persisted.subjects.find(row => row.id === 'a-subject').data.name, 'French', 'same record IDs remain namespaced by account');

const organized = normalizeLibrary({
  subjects: [{ id: 'organization-subject', color: '#c2410c' }],
  folders: [
    { id: 'organization-from', subjectId: 'organization-subject', color: '#2563eb' },
    { id: 'organization-to', subjectId: 'organization-subject', color: '#16a34a' },
    { id: 'organization-nested', subjectId: 'organization-subject', parentId: 'organization-from', color: '#9333ea' }
  ],
  sets: [
    { id: 'organization-first', subjectId: 'organization-subject', folderId: 'organization-to', cardThemeId: 'original' },
    { id: 'organization-moved', subjectId: 'organization-subject', folderId: 'organization-from', cardThemeId: 'sky-mint' }
  ],
  cards: [{ id: 'organization-card', setId: 'organization-moved', front: 'une maison', back: 'ein Haus', attemptCount: 5, correctCount: 3, incorrectCount: 2 }]
});
assert.equal(moveLibraryItem(organized, { type: 'set', id: 'organization-moved', folderId: 'organization-to' }), true);
assert.equal(moveLibraryItem(organized, { type: 'folder', id: 'organization-nested', folderId: 'organization-to' }), true);
const organizationRows = Object.fromEntries(['subjects', 'folders', 'sets', 'cards'].map(table => [table,
  JSON.parse(JSON.stringify(toLibraryRows(table, organized, 'organization-owner'))).sort((a, b) => a.id.localeCompare(b.id))
]));
assert.ok(Object.values(organizationRows).flat().every(row => row.user_id === 'organization-owner'));
assert.equal(organizationRows.sets.find(row => row.id === 'organization-moved').folder_id, 'organization-to', 'the real relational column follows the moved set');
assert.equal(organizationRows.folders.find(row => row.id === 'organization-nested').data.parentId, 'organization-to');
const organizationReload = normalizeLibrary(Object.fromEntries(Object.entries(organizationRows).map(([table, rows]) => [table, rows.map(row => row.data)])));
assert.deepEqual(getLibrarySiblings(organizationReload, 'set', 'organization-moved').map(item => item.id), ['organization-first', 'organization-moved']);
assert.equal(organizationReload.sets.find(item => item.id === 'organization-moved').cardThemeId, 'sky-mint', 'a per-set design remains independent from destination folder color');
assert.equal(organizationReload.folders.find(item => item.id === 'organization-nested').color, '#9333ea', 'moving a folder preserves its own color');
assert.deepEqual(organizationReload.cards, organized.cards, 'organization persistence preserves every learning counter');
assert.equal(moveLibraryItem(organizationReload, { type: 'set', id: 'organization-moved', folderId: null }), true);
assert.equal(toLibraryRows('sets', organizationReload, 'organization-owner').find(row => row.id === 'organization-moved').folder_id, null, 'moving back to subject level persists a null folder relation');

// Exercise real write behavior with a remote store rather than inspecting
// implementation details: unchanged rows and unseen remote additions survive.
const remoteTables = new Map();
const writes = [];
let currentUser = 'writer-owner';
let failNextWrite = false;
let loseReplyAfterCommit = false;
function replyAfterCommit() {
  if (!loseReplyAfterCommit) return { error: null };
  loseReplyAfterCommit = false;
  return { error: new Error('connection lost after commit') };
}
let failTable = null;
let ownerChecks = 0;
const writerErrors = [];
const writerClient = {
  auth: { async getUser() { ownerChecks += 1; return { data: { user: { id: currentUser } }, error: null }; } },
  async rpc(name, payload) {
    if (name === 'save_card_changes') {
      if (!remoteTables.has('cards')) remoteTables.set('cards', new Map());
      writes.push({ table: 'cards', action: payload.p_changes[0].next ? 'compare-write' : 'delete', count: payload.p_changes.length });
      if (failTable === 'cards') { failTable = null; return { error: new Error('partial failure') }; }
      if (failNextWrite) { failNextWrite = false; return { error: new Error('offline') }; }
      const error = applyFixtureCardChanges(remoteTables.get('cards'), currentUser, payload, id => `${currentUser}:${id}`);
      return error ? { error } : replyAfterCommit();
    }
    const { p_table: table, p_rows: records } = payload;
    assert.equal(name, 'save_library_organisation_rows');
    for (const { row, expected } of records) {
      const current = remoteTables.get(table).get(`${currentUser}:${row.id}`);
      if (!current || current.data.position !== expected.position) return { error: Object.assign(new Error('stale'), { code: '40001' }) };
    }
    for (const { row } of records) remoteTables.get(table).set(`${row.user_id}:${row.id}`, structuredClone(row));
    return { error: null };
  },
  from(table) {
    if (!remoteTables.has(table)) remoteTables.set(table, new Map());
    return {
      async upsert(records) {
        writes.push({ table, action: 'upsert', count: records.length });
        if (failTable === table) { failTable = null; return { error: new Error('partial failure') }; }
        if (failNextWrite) { failNextWrite = false; return { error: new Error('offline') }; }
        for (const row of records) remoteTables.get(table).set(`${row.user_id}:${row.id}`, structuredClone(row));
        return replyAfterCommit();
      },
      select() { this.reading = true; return this; },
      delete() { return this; },
      eq(column, userId) { assert.equal(column, 'user_id'); this.userId = userId; return this; },
      async in(column, ids) {
        assert.equal(column, 'id');
        if (this.reading) return { data: ids.map(id => remoteTables.get(table).get(`${this.userId}:${id}`)).filter(Boolean), error: null };
        writes.push({ table, action: 'delete', count: ids.length });
        for (const id of ids) remoteTables.get(table).delete(`${this.userId}:${id}`);
        return replyAfterCommit();
      }
    };
  }
};
const writer = createLibraryWriter({ client: writerClient, onError: error => writerErrors.push(error) });
const writeLibrary = normalizeLibrary({
  subjects: [{ id: 'writer-subject', name: 'French' }],
  sets: [{ id: 'writer-set', subjectId: 'writer-subject' }],
  cards: Array.from({ length: 1201 }, (_, index) => ({ id: `writer-card-${index}`, setId: 'writer-set', front: `mot ${index}`, back: `Wort ${index}` }))
});
await writer.save(writeLibrary, currentUser);
assert.deepEqual(writes.filter(write => write.table === 'cards').map(write => write.count), [500, 500, 201], 'large saves are batched');
writes.length = 0;
const ownerChecksBeforeNoop = ownerChecks;
await writer.save(writeLibrary, currentUser);
assert.equal(writes.length, 0, 'unchanged snapshots perform no database writes');
assert.equal(ownerChecks, ownerChecksBeforeNoop, 'unchanged snapshots perform no network requests');
writeLibrary.cards[0].correctCount = 1;
await writer.save(writeLibrary, currentUser);
assert.deepEqual(writes, [{ table: 'cards', action: 'compare-write', count: 1 }], 'one answer updates only its changed card');

remoteTables.get('cards').set('writer-owner:from-another-tab', { user_id: 'writer-owner', id: 'from-another-tab', data: { front: 'unseen' } });
remoteTables.get('cards').set('another-owner:writer-card-1', { user_id: 'another-owner', id: 'writer-card-1', data: { front: 'private' } });
writeLibrary.cards = writeLibrary.cards.filter(card => card.id !== 'writer-card-1');
await writer.save(writeLibrary, currentUser);
assert.equal(remoteTables.get('cards').has('writer-owner:writer-card-1'), false);
assert.equal(remoteTables.get('cards').has('writer-owner:from-another-tab'), true, 'a stale tab cannot delete a remote addition it never loaded');
assert.equal(remoteTables.get('cards').has('another-owner:writer-card-1'), true, 'deletion is scoped to the original owner');

writeLibrary.cards[0].back = 'first queued answer';
const queuedFirst = writer.save(writeLibrary, currentUser);
writeLibrary.cards[0].back = 'second queued answer';
const queuedSecond = writer.save(writeLibrary, currentUser);
await Promise.all([queuedFirst, queuedSecond]);
assert.equal(remoteTables.get('cards').get('writer-owner:writer-card-0').data.back, 'second queued answer', 'queued snapshots retain their chronological order');

writeLibrary.cards[0].back = 'recover after failure';
failNextWrite = true;
await assert.rejects(writer.save(writeLibrary, currentUser), /offline/);
await writer.save(writeLibrary, currentUser);
assert.equal(remoteTables.get('cards').get('writer-owner:writer-card-0').data.back, 'recover after failure');
assert.equal(writerErrors.length, 1, 'a failed save is surfaced and does not poison later saves');

// Loss of a response does not tell the client whether the transaction committed.
for (const action of ['edit', 'insert', 'delete']) {
  const attempted = structuredClone(writeLibrary);
  if (action === 'edit') attempted.cards[0].back = 'saved without a reply';
  if (action === 'insert') attempted.cards.push({ ...attempted.cards[0], id: 'uncertain-insert' });
  if (action === 'delete') attempted.cards.shift();
  loseReplyAfterCommit = true;
  await assert.rejects(writer.save(attempted, currentUser), /connection lost/);
  await writer.save(writeLibrary, currentUser);
  assert.deepEqual(remoteTables.get('cards').get('writer-owner:writer-card-0')?.data, writeLibrary.cards[0], `undo after an uncertain ${action} restores the original card`);
  assert.equal(remoteTables.get('cards').has('writer-owner:uncertain-insert'), false, 'undo of an uncertain insert removes the committed card');
}

{
  const parallelWriter = createLibraryWriter({ client: writerClient });
  parallelWriter.prime(currentUser, writeLibrary);
  const edited = structuredClone(writeLibrary);
  edited.cards[0].back = 'lost local response';
  loseReplyAfterCommit = true;
  await assert.rejects(parallelWriter.save(edited, currentUser), /connection lost/);
  const savedRow = remoteTables.get('cards').get('writer-owner:writer-card-0');
  savedRow.data.back = 'newer change on another device';
  const writeCount = writes.length;
  await assert.rejects(parallelWriter.save(writeLibrary, currentUser), { code: '40001' });
  assert.equal(writes.length, writeCount, 'a divergent server version stops retry before any write or delete');
  assert.equal(savedRow.data.back, 'newer change on another device');
  savedRow.data = structuredClone(writeLibrary.cards[0]);
}

// Sparse progress snapshots retain unconfirmed answers in order. They may not
// touch unrelated records or interpret an omitted deck as a deletion.
{
  const library = normalizeLibrary({
    subjects: [{ id: 'scope' }], sets: [{ id: 'round-deck', subjectId: 'scope' }],
    cards: ['first', 'second', 'untouched'].map(id => ({ id, setId: 'round-deck', front: id })),
    studySessions: { 'round-deck': { id: 'r', setId: 'round-deck', cardIds: ['first', 'second', 'untouched'], results: [null, null, null], index: 0 } }
  });
  const scoped = createLibraryWriter({ client: writerClient });
  await scoped.save(library, currentUser);
  const round = library.studySessions['round-deck'];
  const [first, second, untouched] = library.cards;
  const latest = [];
  const answer = card => scoped.save(library, currentUser, {
    studyChange: { card, round }, onRecoveryChanges: changes => latest.push(changes)
  });
  Object.defineProperty(untouched, 'toJSON', { configurable: true, value: () => assert.fail('unrelated card was serialised') });
  first.correctCount = 1;
  round.results[0] = true;
  round.index = 1;
  loseReplyAfterCommit = true;
  const failed = assert.rejects(answer(first), /connection lost/);
  second.incorrectCount = 1;
  round.results[1] = false;
  round.index = 2;
  const secondAnswer = answer(second);
  assert.deepEqual(latest[1].cards.map(item => item.after.id), ['first', 'second']);
  assert.equal(latest[0].studySessions[0].after.index, 1);
  await Promise.all([failed, secondAnswer]);
  const savedCard = id => remoteTables.get('cards').get(currentUser + ':' + id).data;
  assert.equal(savedCard('first').correctCount, 1);
  assert.equal(savedCard('second').incorrectCount, 1);
  assert.equal(savedCard('untouched').front, 'untouched');
  assert.deepEqual(remoteTables.get('study_sessions').get(currentUser + ':r').data.results, [true, false, null]);
  delete untouched.toJSON;
  const before = writes.length;
  await scoped.save(library, currentUser);
  assert.equal(writes.length, before, 'the complete baseline survives scoped saves');
  // If an ordinary edit failed, the next answer must include it on retry.
  untouched.front = 'updated offline';
  failNextWrite = true;
  await assert.rejects(scoped.save(library, currentUser), /offline/);
  first.correctCount++;
  await answer(first);
  assert.equal(savedCard('untouched').front, 'updated offline');
  assert.equal(savedCard('first').correctCount, 2);
}
// Starting a round must not repeatedly capture every unrelated card while
// waiting for the first save. Each answer needs a recoverable local draft.
{
  const scoped = createLibraryWriter({ client: writerClient });
  const library = normalizeLibrary({
    subjects: [{ id: 'burst' }], sets: [{ id: 'burst-set', subjectId: 'burst' }],
    cards: Array.from({ length: 12 }, (_, i) => ({ id: 'burst-' + i, setId: 'burst-set', front: 'mot' }))
  });
  await scoped.save(library, currentUser);
  const round = { id: 'burst-round', setId: 'burst-set', cardIds: library.cards.map(c => c.id), results: Array(12).fill(null), index: 0 };
  library.studySessions[round.setId] = round;
  const untouched = library.cards.at(-1);
  Object.defineProperty(untouched, 'toJSON', { configurable: true, value: () => assert.fail('fresh round captured unrelated cards') });
  const before = writes.length, checks = ownerChecks;
  const drafts = [];
  const answer = card => scoped.save(library, currentUser, {
    studyChange: { card, round }, onRecoveryChanges: delta => drafts.push(delta)
  });
  const saving = [answer()];
  for (const card of library.cards.slice(0, 10)) {
    card.correctCount++;
    round.results[round.index++] = true;
    saving.push(answer(card));
  }
  assert.deepEqual(drafts.map(delta => delta.studySessions[0].after.index), Array.from({ length: 11 }, (_, i) => i));
  assert.equal(drafts.at(-1).cards.length, 10);
  await Promise.all(saving);
  assert.equal(ownerChecks - checks, 2, 'one owner check per server batch');
  assert.deepEqual(writes.slice(before).map(({ table, count }) => [table, count]), [['study_sessions', 1], ['cards', 10], ['study_sessions', 1]]);
  const sessions = remoteTables.get('study_sessions');
  assert.deepEqual(sessions.get(currentUser + ':' + round.id).data, round);
  for (const card of library.cards.slice(0, 10)) {
    assert.deepEqual(remoteTables.get('cards').get(currentUser + ':' + card.id).data, card);
  }
  delete untouched.toJSON;
  const replacement = { ...round, id: 'replacement' };
  library.studySessions[round.setId] = replacement;
  await scoped.save(library, currentUser, { studyChange: { round: replacement } });
  assert.equal(sessions.has(currentUser + ':' + round.id), false, 'replacing an old round still removes its predecessor');
  assert.equal(sessions.has(currentUser + ':' + replacement.id), true);

  // A committed answer can lose its reply while two corrections wait.
  // The draft must recognise the committed version and restore the latest.
  const card = library.cards[0];
  const grade = count => {
    card.correctCount = count;
    return scoped.save(library, currentUser, {
      studyChange: { card }, onRecoveryChanges: delta => drafts.push(delta)
    });
  };
  loseReplyAfterCommit = true;
  const lost = assert.rejects(grade(2), /connection lost/);
  const committed = structuredClone(library);
  const correction = grade(3);
  const final = grade(4);
  const restored = mergePendingLibrary(committed, null, { changes: drafts.at(-1) });
  assert.equal(restored.cards[0].correctCount, 4);
  assert.deepEqual(drafts.at(-1).cards[0].intermediate.map(row => row.correctCount), [2],
    'a superseded correction that never left the queue cannot match a remote edit');
  await Promise.all([lost, correction, final]);
  const saved = () => remoteTables.get('cards').get(currentUser + ':' + card.id).data.correctCount;
  assert.equal(saved(), 4);
  const first = grade(5), second = grade(6);
  const flushed = scoped.flush();
  const overdue = grade(7);
  card.correctCount = 8;
  const cancelled = scoped.save(library, currentUser, { studyChange: { card }, isCurrentOwner: () => false });
  await Promise.all([first, second, flushed, assert.rejects(overdue, /aktive Sitzung/), assert.rejects(cancelled, /aktive Sitzung/)]);
  assert.equal(saved(), 6, 'a flush separates batches and an invalid owner prevents the entire later batch');
}
// Two independent tabs load the same deck. One edits a translation while
// the other grades multiple cards from the old version in quick succession.
{
  const editor = createLibraryWriter({ client: writerClient });
  const learner = createLibraryWriter({ client: writerClient });
  const local = normalizeLibrary({
    subjects: [{ id: 'tabs' }], sets: ['en', 'fr'].map(id => ({ id, subjectId: 'tabs' })),
    cards: ['one', 'two', 'three', 'un', 'deux'].map((id, i) => ({ id: 'tabs-' + id, setId: i < 3 ? 'en' : 'fr', front: id })),
    studySessions: { fr: { id: 'tabs-fr', setId: 'fr', index: 0, cardIds: ['tabs-un', 'tabs-deux'], results: [null, null] } }
  });
  const server = structuredClone(local);
  await editor.save(server, currentUser);
  learner.prime(currentUser, local);
  server.cards[1].back = 'zwei';
  server.cards[1].updatedAt = '2026-12-10T08:59:59.000Z';
  server.studySessions.fr.index = 1;
  await editor.save(server, currentUser);

  const learnerBackup = createPendingRecovery({ storage });
  const editorBackup = createPendingRecovery({ storage });
  const otherToken = editorBackup.stage(currentUser, server);
  const round = local.studySessions.en = { id: 'tabs-en', setId: 'en', cardIds: local.cards.slice(0, 3).map(c => c.id), results: [null, null, null], index: 0 };
  const submit = card => {
    let token;
    return learner.save(local, currentUser, {
      studyChange: { round, card },
      onRecoveryChanges: changes => { token = learnerBackup.stage(currentUser, local, { changes }); }
    }).then(() => learnerBackup.acknowledge(currentUser, token));
  };
  const start = submit();
  const answers = local.cards.slice(0, 2).map((card, i) => {
    updateCardAnswer(card, null, i === 0, '2026-12-10T09:00:0' + i + '.000Z');
    round.results[round.index++] = i === 0;
    return assert.rejects(submit(card), { code: 'WW409' });
  });
  await Promise.all([start, ...answers]);
  assert.equal(editorBackup.get(currentUser).token, otherToken);
  assert.equal(learnerBackup.get('another-owner'), null);
  const draft = learnerBackup.get(currentUser);
  assert.deepEqual(draft.changes.studySessions.map(entry => entry.after.id), [round.id]);
  assert.deepEqual(draft.changes.cards.map(entry => entry.after), local.cards.slice(0, 2));
  const persisted = id => remoteTables.get('study_sessions').get(currentUser + ':' + id).data;
  assert.deepEqual(persisted('tabs-fr'), server.studySessions.fr, 'an unrelated round changed by another tab remains untouched');
  server.studySessions.en = persisted(round.id);
  const restored = mergePendingLibrary(server, null, draft);
  assert.equal(restored.cards[1].back, 'zwei');
  assert.deepEqual(restored.studySessions.en, round);
  for (const [i, card] of restored.cards.slice(0, 2).entries()) {
    for (const field of ['lastReviewedAt', 'nextReviewAt', 'updatedAt']) assert.equal(card[field], local.cards[i][field]);
  }
  const divergent = structuredClone(server);
  updateCardAnswer(divergent.cards[0], null, false, '2026-12-10T09:00:05.000Z');
  assert.throws(() => mergePendingLibrary(divergent, null, draft), { code: 'RECOVERY_CONFLICT' });
  learnerBackup.acknowledge(currentUser, draft.token);
  editorBackup.acknowledge(currentUser, otherToken);
}
// A stale grade in a second deck must not roll back a valid queued answer
// from the first deck by joining it in the same atomic card request.
{
  const scoped = createLibraryWriter({ client: writerClient });
  const library = normalizeLibrary({
    subjects: [{ id: 'multi' }], sets: ['multi-a', 'multi-b'].map(id => ({ id, subjectId: 'multi' })),
    cards: ['multi-a', 'multi-a', 'multi-b'].map((setId, i) => ({ id: 'multi-' + i, setId, front: 'mot' }))
  });
  await scoped.save(library, currentUser);
  const remote = i => remoteTables.get('cards').get(currentUser + ':multi-' + i).data;
  remote(2).back = 'another tab';
  const submit = card => {
    card.correctCount++;
    return scoped.save(library, currentUser, { studyChange: { card } });
  };
  await Promise.all([submit(library.cards[0]), submit(library.cards[1]), assert.rejects(submit(library.cards[2]), { code: 'WW409' })]);
  assert.equal(remote(1).correctCount, 1);
  assert.equal(remote(2).back, 'another tab');
}
const beforePartialSave = structuredClone(writeLibrary);
writeLibrary.subjects[0].name = 'partially written subject';
writeLibrary.cards[0].back = 'pending card';
failTable = 'cards';
await assert.rejects(writer.save(writeLibrary, currentUser), /partial failure/);
assert.equal(remoteTables.get('subjects').get('writer-owner:writer-subject').data.name, 'partially written subject');
await writer.save(beforePartialSave, currentUser);
assert.equal(remoteTables.get('subjects').get('writer-owner:writer-subject').data.name, beforePartialSave.subjects[0].name, 'retrying a rolled-back library repairs a batch that succeeded before a later failure');

const writeCount = writes.length;
currentUser = 'another-owner';
await assert.rejects(writer.save(writeLibrary, 'writer-owner'), /aktive Sitzung hat sich geändert/);
assert.equal(writes.length, writeCount, 'an account switch rejects a pending save before touching remote records');

const organisationOwner = 'organisation-writer-owner';
const organisationTables = ['subjects', 'folders', 'sets'];
const legacyOrganisation = {
  subjects: [{ id: 'source' }, { id: 'destination' }, { id: 'unrelated' }],
  folders: [{ id: 'origin', subjectId: 'source' }, { id: 'target', subjectId: 'destination' }],
  sets: [
    { id: 'moving', subjectId: 'source', folderId: 'origin', name: 'Verben' },
    { id: 'remaining', subjectId: 'source', folderId: 'origin', position: 3 },
    { id: 'target-set', subjectId: 'destination' },
    { id: 'unrelated-set', subjectId: 'unrelated' }
  ],
  cards: [{ id: 'moving-card', setId: 'moving', front: 'fliehen', back: 'fuir', correctCount: 3 }]
};
const organisationRemote = Object.fromEntries(organisationTables.map(table => [table, toLibraryRows(table, structuredClone(legacyOrganisation), organisationOwner)]));
const organisationRequests = [];
const checkedOrganisationWrites = [];
const organisationWrites = [];
let organisationAccount = organisationOwner;
let organisationError;
let metadataReplyError;
const organisationClient = {
  auth: { async getUser() { return { data: { user: { id: organisationAccount } }, error: null }; } },
  async rpc(name, payload) {
    if (name === 'save_card_changes') {
      organisationWrites.push({ table: 'cards', records: payload.p_changes });
      return { error: null };
    }
    if (name === 'save_library_organisation_rows') {
      const { p_table: table, p_rows: entries } = payload;
      checkedOrganisationWrites.push(structuredClone(payload));
      if (metadataReplyError) return { error: metadataReplyError };
      for (const { expected, row } of entries) {
        const current = organisationRemote[table].find(item => item.id === row.id);
        if (!current || current.subject_id !== expected.subjectId || current.folder_id !== expected.folderId ||
          (current.data.position ?? null) !== expected.position) {
          return { error: Object.assign(new Error('stale organisation'), { code: '40001' }) };
        }
      }
      for (const { row } of entries) {
        const index = organisationRemote[table].findIndex(current => current.id === row.id);
        organisationRemote[table][index] = structuredClone(row);
      }
      return { error: null };
    }
    organisationRequests.push({ name, payload: structuredClone(payload) });
    if (organisationError) return { error: organisationError };
    for (const table of organisationTables) {
      for (const change of payload.p_changes[table]) {
        const row = organisationRemote[table].find(item => item.id === change.id);
        const { id, ...updatedFields } = change;
        Object.assign(row.data, updatedFields);
        if (table !== 'subjects') row.subject_id = change.subjectId;
        if (table === 'sets') row.folder_id = change.folderId;
      }
    }
    return { error: null };
  },
  from(table) {
    return {
      async upsert(records) { organisationWrites.push({ table, records }); return { error: null }; },
      select() { return this; },
      eq(field, userId) { assert.equal(field, 'user_id'); assert.equal(userId, organisationOwner); return this; },
      async in(field, ids) { assert.equal(field, 'id'); return { data: organisationRemote[table].filter(row => ids.includes(row.id)) }; }
    };
  }
};
const organisationWriter = createLibraryWriter({ client: organisationClient });
const staleOrganisationWriter = createLibraryWriter({ client: organisationClient });
const organisationBefore = normalizeLibrary(legacyOrganisation);
const organisationAfter = structuredClone(organisationBefore);
assert.equal(moveLibraryItem(organisationAfter, { type: 'set', id: 'moving', subjectId: 'destination', folderId: null }), true);
organisationWriter.prime(organisationOwner, organisationBefore, organisationRemote);
staleOrganisationWriter.prime(organisationOwner, organisationBefore, organisationRemote);

organisationError = Object.assign(new Error('organisation changed on another device'), { code: '40001' });
await assert.rejects(organisationWriter.organise(organisationBefore, organisationAfter, organisationOwner), { code: '40001' });
assert.equal(organisationRemote.sets.find(row => row.id === 'moving').folder_id, 'origin');
assert.deepEqual(organisationWrites, [], 'a rejected organisation does not fall back to ordinary writes');
organisationError = null;
await organisationWriter.organise(organisationBefore, organisationAfter, organisationOwner);
assert.deepEqual(organisationRequests[1], organisationRequests[0], 'a failed transaction leaves its baseline intact');
const { name: organisationProcedure, payload: organisationPayload } = organisationRequests[1];
assert.equal(organisationProcedure, 'organise_library');
assert.deepEqual(Object.keys(organisationPayload.p_changes), organisationTables);
assert.equal(organisationPayload.p_expected.sets.find(record => record.id === 'target-set').position, null, 'the expected state uses stored positions, including missing positions');
assert.deepEqual(organisationPayload.p_changes.sets, [
  { id: 'remaining', subjectId: 'source', folderId: 'origin', position: 0 },
  { id: 'target-set', subjectId: 'destination', folderId: null, position: 0 },
  { id: 'moving', subjectId: 'destination', folderId: null, position: 1 }
]);
assert.deepEqual(organisationPayload.p_changes.subjects, []);
assert.deepEqual(organisationPayload.p_changes.folders, []);
assert.equal(organisationRemote.sets.find(row => row.id === 'unrelated-set').data.position, undefined);
assert.equal(organisationRemote.sets.find(row => row.id === 'moving').data.name, 'Verben');
assert.deepEqual(organisationAfter.cards, organisationBefore.cards);

await organisationWriter.save(organisationAfter, organisationOwner);
assert.deepEqual(organisationWrites, [], 'an ordinary save must not repeat a committed move or a legacy-position repair');
const afterLearning = structuredClone(organisationAfter);
afterLearning.cards[0].correctCount += 1;
await organisationWriter.save(afterLearning, organisationOwner);
assert.deepEqual(organisationWrites.map(write => write.table), ['cards'], 'learning after a move updates only the card');

const staleStudy = structuredClone(organisationBefore);
staleStudy.sets.find(set => set.id === 'moving').lastStudiedAt = '2026-11-14T10:00:00.000Z';
await assert.rejects(staleOrganisationWriter.save(staleStudy, organisationOwner), { code: '40001' });
assert.deepEqual(checkedOrganisationWrites[0].p_rows[0].expected_data, legacyOrganisation.sets[0],
  'check actual stored deck metadata, not client-normalised defaults');
assert.deepEqual(checkedOrganisationWrites[0].p_rows[0].expected,
  { id: 'moving', subjectId: 'source', folderId: 'origin', position: null });
assert.equal(organisationRemote.sets.find(row => row.id === 'moving').subject_id, 'destination', 'a stale learning tab cannot move the set back');
assert.deepEqual(organisationWrites.map(write => write.table), ['cards'], 'a stale metadata update never falls back to an unconditional upsert');

const reloadedOrganisation = normalizeLibrary(Object.fromEntries(organisationTables.map(table => [table, organisationRemote[table].map(row => row.data)])));
staleOrganisationWriter.prime(organisationOwner, reloadedOrganisation, organisationRemote);
reloadedOrganisation.sets.find(set => set.id === 'moving').lastStudiedAt = '2026-11-14T10:00:00.000Z';
await staleOrganisationWriter.save(reloadedOrganisation, organisationOwner);
assert.equal(organisationRemote.sets.find(row => row.id === 'moving').data.lastStudiedAt, '2026-11-14T10:00:00.000Z');
assert.equal(organisationRemote.sets.find(row => row.id === 'moving').subject_id, 'destination', 'retry after reload keeps the current location');

const organisationReturn = structuredClone(afterLearning);
assert.equal(moveLibraryItem(organisationReturn, { type: 'set', id: 'moving', subjectId: 'source', folderId: 'origin' }), true);
organisationAccount = 'someone-else';
await assert.rejects(organisationWriter.organise(afterLearning, organisationReturn, organisationOwner), /aktive Sitzung hat sich geändert/);
assert.equal(organisationRequests.length, 2, 'an account switch cannot start a move');
organisationAccount = organisationOwner;
await organisationWriter.organise(afterLearning, organisationReturn, organisationOwner);
assert.deepEqual(organisationRequests[2].payload.p_expected.sets.find(record => record.id === 'moving'),
  { id: 'moving', subjectId: 'destination', folderId: null, position: 1 }, 'the next move compares against the committed location and position');

// Loading normalises legacy values, and moving only persists location fields.
// An uncertain metadata request must compare against the actual stored shape.
for (const moveFirst of [false, true]) {
  const library = normalizeLibrary(Object.fromEntries(organisationTables.map(table => [table, organisationRemote[table].map(row => structuredClone(row.data))])));
  const verified = createLibraryWriter({ client: organisationClient });
  verified.prime(organisationOwner, library, organisationRemote);
  const snapshot = structuredClone(library);
  const record = snapshot.sets.find(set => set.id === 'moving');
  if (moveFirst) {
    moveLibraryItem(snapshot, { type: 'set', id: record.id, subjectId: 'destination', folderId: null });
    record.updatedAt = 'client timestamp after moving';
    await verified.organise(library, snapshot, organisationOwner);
  } else {
    const legacy = organisationRemote.sets.find(row => row.id === record.id);
    delete legacy.data.updatedAt;
    record.updatedAt = 'normalised legacy timestamp';
    verified.prime(organisationOwner, snapshot, organisationRemote);
  }
  record.name = moveFirst ? 'edited after move' : 'edited legacy row';
  metadataReplyError = new Error('network unavailable');
  await assert.rejects(verified.save(snapshot, organisationOwner), /network unavailable/);
  metadataReplyError = null;
  await verified.save(snapshot, organisationOwner);
  assert.equal(organisationRemote.sets.find(row => row.id === record.id).data.updatedAt, record.updatedAt);
}

const lifecycle = [];
const lifecycleWriter = createLibraryWriter({ client: writerClient, onStart: state => lifecycle.push(['start', state.pending]), onSuccess: state => lifecycle.push(['success', state.pending]), onError: (_error, state) => lifecycle.push(['error', state.pending]) });
await Promise.all([lifecycleWriter.save({ cards: [] }, currentUser), lifecycleWriter.save({ cards: [] }, currentUser)]);
assert.deepEqual(lifecycle, [['start', 1], ['start', 2], ['success', 1], ['success', 0]], 'save status stays pending until the whole queue settles');

const recovery = createPendingRecovery({ storage, now: () => '2026-11-04T18:00:00.000Z' });
const recoveryLibrary = { cards: [{ id: 'offline-card', front: 'un château', back: 'eine Burg' }] };
const firstPending = recovery.stage('offline-owner', recoveryLibrary);
recoveryLibrary.cards[0].back = 'updated while another request runs';
const latestPending = recovery.stage('offline-owner', recoveryLibrary);
recovery.acknowledge('offline-owner', firstPending);
assert.equal(recovery.get('offline-owner').library.cards[0].back, 'updated while another request runs', 'an older successful save must not clear newer pending work');
assert.equal(recovery.get('another-owner'), null, 'pending recovery is namespaced by account');
const recoveryAfterReload = createPendingRecovery({ storage });
assert.equal(recoveryAfterReload.get('offline-owner').savedAt, '2026-11-04T18:00:00.000Z');
assert.deepEqual(recoveryAfterReload.get('offline-owner').library, recoveryLibrary, 'unsynced work survives a fresh repository instance');
recoveryAfterReload.acknowledge('offline-owner', latestPending);
assert.equal(recoveryAfterReload.get('offline-owner'), null, 'only successful persistence of the newest snapshot clears its pending marker');
const staleOrganisationRecovery = recovery.stage('offline-owner', recoveryLibrary);
recovery.preserveOrganisation('offline-owner');
assert.equal(recoveryAfterReload.get('offline-owner').preserveOrganisation, true, 'an organisation conflict survives a fresh repository instance');
assert.equal(recoveryAfterReload.get('offline-owner').token, staleOrganisationRecovery);
assert.equal(recoveryAfterReload.get('offline-owner').savedAt, '2026-11-04T18:00:00.000Z');
recoveryAfterReload.acknowledge('offline-owner', staleOrganisationRecovery);
recovery.stage('offline-owner', recoveryLibrary);
assert.equal(recovery.discard('offline-owner', 'outdated-notice'), false, 'an outdated notice cannot discard a newer recovery');
recovery.discard('another-owner');
assert.notEqual(recovery.get('offline-owner'), null);
recovery.discard('offline-owner');
assert.equal(recovery.get('offline-owner'), null, 'explicit discard affects only the browser recovery copy');
values.set(userLibraryPendingKey('broken-owner'), '{invalid');
assert.equal(recovery.get('broken-owner'), null, 'a corrupt recovery copy cannot crash loading');

// Same account, two documents, and a draft from a previous release.
{
  const user = 'shared-device';
  const a = createPendingRecovery({ storage });
  const b = createPendingRecovery({ storage });
  const legacyKey = userLibraryPendingKey(user);
  storage.setItem(legacyKey, JSON.stringify({ version: 1, token: 'legacy', library: recoveryLibrary }));
  const first = a.stage(user, { name: 'First document' });
  const second = b.stage(user, { name: 'Second document' });
  assert.equal(a.get(user).token, first);
  b.acknowledge(user, second);
  assert.equal(a.get(user).token, first, 'another tab cannot clear an offline draft');
  const fresh = createPendingRecovery({ storage });
  assert.equal(fresh.get(user).token, first);
  const edited = a.stage(user, { name: 'Newer draft' });
  fresh.acknowledge(user, first);
  assert.equal(fresh.get(user).token, edited, 'the draft advanced during recovery');
  assert.ok(fresh.discard(user, edited));
  assert.equal(fresh.get(user).token, 'legacy');
  assert.ok(fresh.discard(user, 'legacy'));
  assert.equal(fresh.get(user), null);
}

{
  const round = { id: 'finished', setId: 'deck' };
  const server = { sets: [{ id: 'deck' }], studySessions: { deck: round } };
  const changes = { studyHistory: [{ before: null, after: { ...round, known: 3 } }] };
  assert.deepEqual(mergePendingLibrary(server, null, { changes }).studySessions, {});
  server.studySessions.deck = { ...round, id: 'next' };
  assert.deepEqual(mergePendingLibrary(server, null, { changes }).studySessions, server.studySessions);
}

{
  const before = { id: 'deck', subjectId: 's', name: 'Original' };
  const renamed = { ...before, name: 'Changed' };
  const rated = { ...before, lastFullRound: { known: 7, cardCount: 10 } };
  const recover = (remote, local) => mergePendingLibrary({ subjects: [{ id: 's' }], sets: [remote] }, null,
    { changes: { sets: [{ before, after: local }] } }).sets[0];
  assert.deepEqual(recover(renamed, rated), { ...rated, name: renamed.name });
  assert.deepEqual(recover(rated, renamed), { ...rated, name: renamed.name });
  assert.throws(() => recover({ ...before, lastFullRound: { known: 3, cardCount: 10 } }, rated),
    { code: 'RECOVERY_CONFLICT' });
}

const remoteRecoveryLibrary = {
  subjects: [{ id: 'shared-subject', name: 'French' }],
  folders: [{ id: 'new-remote-folder', subjectId: 'shared-subject' }],
  sets: [{ id: 'shared-set', name: 'Remote name', lastStudiedAt: '2026-11-01T10:00:00Z' }, { id: 'remote-set', name: 'New remote set' }],
  cards: [{ id: 'shared-card', setId: 'shared-set', front: 'un livre', attemptCount: 2 }, { id: 'remote-card', setId: 'remote-set', front: 'une maison' }],
  studySessions: { 'shared-set': { id: 'remote-session', setId: 'shared-set', startedAt: '2026-11-02T10:00:00Z' }, 'remote-set': { id: 'other-session', setId: 'remote-set', startedAt: '2026-11-01T10:00:00Z' } },
  studyHistory: [{ id: 'remote-completion', setId: 'remote-set', completedAt: '2026-11-03T10:00:00Z' }]
};
const localRecoveryLibrary = {
  subjects: [{ id: 'shared-subject', name: 'Français' }], folders: [],
  sets: [{ id: 'shared-set', name: 'Local edit', lastStudiedAt: '2026-11-04T10:00:00Z' }],
  cards: [{ id: 'shared-card', setId: 'shared-set', front: 'un livre', attemptCount: 3 }, { id: 'local-card', setId: 'shared-set', front: 'un château' }],
  studySessions: { 'shared-set': { id: 'local-session', setId: 'shared-set', startedAt: '2026-11-04T10:00:00Z' } },
  studyHistory: []
};
assert.throws(() => mergePendingLibrary(remoteRecoveryLibrary, localRecoveryLibrary), { code: 'RECOVERY_CONFLICT' },
  'a legacy draft cannot confirm which rows changed since it has no baseline');
assert.equal(remoteRecoveryLibrary.sets[0].name, 'Remote name');
const confirmedLegacy = mergePendingLibrary(remoteRecoveryLibrary, { cards: [remoteRecoveryLibrary.cards[0]] });
assert.deepEqual(confirmedLegacy.cards, remoteRecoveryLibrary.cards, 'a legacy draft can be acknowledged when every contained row already matches the server');
assert.deepEqual(confirmedLegacy.studyHistory, remoteRecoveryLibrary.studyHistory);

const versionedBase = normalizeLibrary({
  subjects: [{ id: 'recovery-subject', name: 'French' }],
  sets: [{ id: 'recovery-set', subjectId: 'recovery-subject' }],
  cards: [
    { id: 'recovery-edited', setId: 'recovery-set', front: 'mot', back: 'Wort' },
    { id: 'recovery-untouched', setId: 'recovery-set', front: 'école', back: 'Schule' },
    { id: 'recovery-removed-remotely', setId: 'recovery-set', front: 'route', back: 'Strasse' }
  ],
  studySessions: { 'recovery-set': { id: 'old-round', setId: 'recovery-set', cardIds: ['recovery-edited'], results: [null], index: 0, startedAt: '2026-11-01T10:00:00Z' } }
});
const versionedWriter = createLibraryWriter({ client: writerClient });
versionedWriter.prime('recovery-owner', versionedBase);
const versionedLocal = structuredClone(versionedBase);
versionedLocal.cards.find(card => card.id === 'recovery-edited').back = 'das Wort';
versionedLocal.studySessions['recovery-set'].id = 'new-round';
const changes = versionedWriter.recoveryChanges(versionedLocal, 'recovery-owner');
assert.deepEqual(Object.keys(changes), ['cards', 'studySessions'], 'recovery stores changed records only');
assert.equal(changes.cards.length, 1);
assert.equal(changes.studySessions[0].before.id, 'old-round', 'replacement sessions are compared per deck');
const versionedToken = recovery.stage('recovery-owner', versionedLocal, { changes });
const versionedDraft = recoveryAfterReload.get('recovery-owner');
assert.equal(versionedDraft.library, undefined, 'a versioned draft does not store the entire library');
assert.deepEqual(versionedDraft.changes, changes);
recovery.preserveOrganisation('recovery-owner');
assert.equal(recoveryAfterReload.get('recovery-owner').preserveOrganisation, true);

const freshServer = structuredClone(versionedBase);
freshServer.cards.find(card => card.id === 'recovery-untouched').back = 'die Schule';
freshServer.cards = freshServer.cards.filter(card => card.id !== 'recovery-removed-remotely');
const previouslyEditedIndex = freshServer.cards.findIndex(card => card.id === 'recovery-edited');
freshServer.cards[previouslyEditedIndex] = Object.fromEntries(Object.entries(freshServer.cards[previouslyEditedIndex]).reverse());
const restoredDraft = mergePendingLibrary(freshServer, undefined, { changes: versionedDraft.changes });
assert.equal(restoredDraft.cards.find(card => card.id === 'recovery-edited').back, 'das Wort');
assert.equal(restoredDraft.cards.find(card => card.id === 'recovery-untouched').back, 'die Schule', 'another device’s edits to untouched cards survive recovery');
assert.equal(restoredDraft.cards.some(card => card.id === 'recovery-removed-remotely'), false, 'recovery does not resurrect untouched cards removed on another device');
assert.equal(restoredDraft.studySessions['recovery-set'].id, 'new-round');
assert.deepEqual(mergePendingLibrary(restoredDraft, undefined, { changes: versionedDraft.changes }), restoredDraft, 'already-written recovery entries are idempotent');

// A newer local choice can be staged while the previous save is on the wire.
// Reloads may therefore see either the original row or an intermediate commit.
for (const finalAnswer of ['third', 'original']) {
  const remote = normalizeLibrary({ subjects: [{ id: 's' }], sets: [{ id: 'set', subjectId: 's' }],
    cards: [{ id: 'c', setId: 'set', back: 'original' }] });
  const pendingClient = { auth: { async getUser() { return { data: { user: { id: 'queued-owner' } } }; } },
    async rpc(name) { assert.equal(name, 'save_card_changes'); return { error: null }; } };
  const queuedWriter = createLibraryWriter({ client: pendingClient });
  queuedWriter.prime('queued-owner', remote);
  const edited = structuredClone(remote);
  const writesInOrder = [];
  let latestDelta;
  for (const answer of ['first', 'second', finalAnswer]) {
    edited.cards[0].back = answer;
    writesInOrder.push(queuedWriter.save(edited, 'queued-owner', { onRecoveryChanges: delta => { latestDelta = delta; } }));
  }
  for (const accepted of ['original', 'first', 'second', finalAnswer]) {
    const server = structuredClone(remote);
    server.cards[0].back = accepted;
    const recovered = mergePendingLibrary(server, null, { changes: latestDelta });
    assert.equal(recovered.cards[0].back, finalAnswer, 'restore newest queued intent, even after a preceding request committed');
  }
  const persistedToken = recovery.stage('queued-owner', null, { changes: latestDelta });
  assert.deepEqual(createPendingRecovery({ storage }).get('queued-owner')?.changes, latestDelta, 'intermediate versions survive browser reload');
  recovery.acknowledge('queued-owner', persistedToken);
  const elsewhere = structuredClone(remote);
  elsewhere.cards[0].back = 'edited elsewhere';
  assert.throws(() => mergePendingLibrary(elsewhere, null, { changes: latestDelta }), { code: 'RECOVERY_CONFLICT' });
  await Promise.all(writesInOrder);
  queuedWriter.releaseOwners();
  await queuedWriter.flush();
  assert.equal(queuedWriter.recoveryChanges(edited, 'queued-owner'), undefined, 'logout releases the previous account’s in-memory baseline');
}

// A long offline round must fit browser storage without losing the ability
// to recognise an acknowledgement for any queued intermediate answer.
{
  const ids = Array.from({ length: 10000 }, (_, index) => `card-${String(index).padStart(27, '0')}`);
  const initial = { id: 'offline-round', setId: 'large-set', cardIds: ids, results: Array(ids.length).fill(null), historyCardIds: [], index: 0 };
  const initialLibrary = { ...normalizeLibrary({ subjects: [{ id: 's' }], sets: [{ id: initial.setId, subjectId: 's' }] }), studySessions: { [initial.setId]: initial } };
  const offlineWriter = createLibraryWriter({ client: { auth: { async getUser() { throw new Error('offline'); } } } });
  offlineWriter.prime('large-owner', initialLibrary);
  const next = structuredClone(initialLibrary);
  const round = next.studySessions[initial.setId];
  let latest, intermediateServer;
  for (let i = 0; i < 24; i++) {
    round.results[i] = i % 2 === 0;
    round.index++;
    round.historyCardIds.push(ids[i]);
    await assert.rejects(offlineWriter.save(next, 'large-owner', { onRecoveryChanges(changes) { latest = changes; } }), /offline/);
    if (i === 12) intermediateServer = structuredClone(next);
  }
  assert.ok(JSON.stringify(latest).length < 2.2 * JSON.stringify(initial).length, 'intermediates use bounded space per answer in a 10000-card round');
  const draftStore = createPendingRecovery({ storage });
  draftStore.stage('large-owner', null, { changes: latest });
  const fromStorage = createPendingRecovery({ storage }).get('large-owner').changes;
  assert.deepEqual(mergePendingLibrary(intermediateServer, null, { changes: fromStorage }).studySessions, next.studySessions);
  intermediateServer.studySessions[initial.setId].results[9999] = true;
  assert.throws(() => mergePendingLibrary(intermediateServer, null, { changes: fromStorage }), { code: 'RECOVERY_CONFLICT' });
}

const sameCardConflict = structuredClone(freshServer);
sameCardConflict.cards[previouslyEditedIndex].back = 'another device';
assert.throws(() => mergePendingLibrary(sameCardConflict, undefined, { changes }), { code: 'RECOVERY_CONFLICT', conflictCount: 1 });
assert.equal(sameCardConflict.cards[previouslyEditedIndex].back, 'another device');
{
  const serverCard = sameCardConflict.cards[previouslyEditedIndex];
  const withProgress = { ...serverCard, englishSide: 'front', correctCount: 12, attemptCount: 15 };
  const snapshot = { ...sameCardConflict, cards: sameCardConflict.cards.map(c => c === serverCard ? withProgress : c) };
  for (const source of ['local', 'remote']) {
    const cardChoices = new Map([[serverCard.id, { source, remote: withProgress }]]);
    const merged = mergePendingLibrary(snapshot, null, { changes, cardChoices }).cards.find(c => c.id === serverCard.id);
    assert.equal(merged.back, source === 'remote' ? serverCard.back : changes.cards[0].after.back);
    assert.equal(merged.englishSide, source === 'remote' ? 'front' : undefined, 'The English side follows the chosen card text.');
    assert.equal(merged.correctCount, 12);
    assert.equal(merged.attemptCount, 15);
    assert.throws(() => mergePendingLibrary(sameCardConflict, null, { changes, cardChoices }), { code: 'RECOVERY_CONFLICT' },
      'A selection is bound to the version actually displayed.');
  }
}
assert.equal(recoveryAfterReload.get('recovery-owner').token, versionedToken, 'a conflict leaves the browser draft intact');
const deletedEditedCard = { ...freshServer, cards: freshServer.cards.filter(card => card.id !== 'recovery-edited') };
assert.throws(() => mergePendingLibrary(deletedEditedCard, undefined, { changes }), { code: 'RECOVERY_CONFLICT' });
const deletedParent = { ...freshServer, sets: [] };
assert.throws(() => mergePendingLibrary(deletedParent, undefined, { changes: { cards: [{ before: null, after: { id: 'new-card', setId: 'recovery-set' } }] } }), { code: 'RECOVERY_CONFLICT' });

const versionedStaleWriter = createLibraryWriter({ client: organisationClient });
versionedStaleWriter.prime(organisationOwner, organisationBefore);
const organisationDraft = versionedStaleWriter.recoveryChanges(staleStudy, organisationOwner);
const repairedOrganisation = mergePendingLibrary(organisationAfter, undefined, { changes: organisationDraft, preserveOrganisation: true });
assert.deepEqual(repairedOrganisation.sets.find(set => set.id === 'moving'),
  { ...organisationAfter.sets.find(set => set.id === 'moving'), lastStudiedAt: '2026-11-14T10:00:00.000Z' });
const capacityValues = new Map();
let capacityFull = false;
const capacityStorage = {
  get length() { return capacityValues.size; },
  key: i => [...capacityValues.keys()][i],
  getItem: key => capacityValues.get(key),
  setItem(key, value) {
    if (capacityFull) throw new Error('quota exceeded');
    capacityValues.set(key, value);
  },
  removeItem: key => capacityValues.delete(key)
};
const recoveringTab = createPendingRecovery({ storage: capacityStorage });
const secondTab = createPendingRecovery({ storage: capacityStorage });
const persistedDraft = recoveringTab.stage('capacity-owner', versionedLocal, { changes });
const inMemoryChanges = structuredClone(changes);
inMemoryChanges.cards[0].after.back = 'only in this tab';
capacityFull = true;
let memoryDraft;
console.warn = () => {};
try { memoryDraft = recoveringTab.stage('capacity-owner', versionedLocal, { changes: inMemoryChanges }); }
finally { console.warn = originalWarn; }
assert.equal(recoveringTab.get('capacity-owner').inMemoryOnly, true);
assert.equal(recoveringTab.get('capacity-owner').changes.cards[0].after.back, 'only in this tab');
assert.equal(secondTab.get('capacity-owner').token, persistedDraft, 'a failed storage write retains the prior durable draft');
capacityFull = false;
const otherTabsDraft = secondTab.stage('capacity-owner', versionedLocal, { changes });
recoveringTab.acknowledge('capacity-owner', memoryDraft);
assert.equal(secondTab.get('capacity-owner').token, otherTabsDraft, 'successful volatile recovery cannot clear a more recent draft from another tab');
const recentLibrary = { sets: [{ id: 'from-set', lastStudiedAt: '2026-11-04T10:00:00Z' }, { id: 'from-session' }, { id: 'from-history' }, { id: 'invalid', lastStudiedAt: 'invalid date' }],
  studySessions: { 'from-session': { setId: 'from-session', startedAt: '2026-11-03T10:00:00Z' } },
  studyHistory: [{ setId: 'from-history', completedAt: '2026-11-02T10:00:00Z' }, { setId: 'deleted-set', completedAt: '2026-11-05T10:00:00Z' }],
  recent: [{ setId: 'from-history', at: '2026-11-01T10:00:00Z' }] };
assert.deepEqual(deriveRecentStudySets(recentLibrary), [{ setId: 'from-set', at: '2026-11-04T10:00:00Z' }, { setId: 'from-session', at: '2026-11-03T10:00:00Z' }, { setId: 'from-history', at: '2026-11-02T10:00:00Z' }], 'recent learning survives reload using persisted set timestamps and legacy session/history fallbacks');

const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
// A delayed reply may acknowledge only its own token. The next account
// can use identical IDs without absorbing the old account's queued answers.
{
  let owner = 'former';
  const sent = deferred(), reply = deferred(), calls = [];
  const backups = createPendingRecovery({ storage });
  const writer = createLibraryWriter({ client: {
    auth: { async getUser() { return { data: { user: { id: owner } } }; } },
    async rpc(_, { p_owner, p_changes }) {
      calls.push([p_owner, p_changes[0].next.data.correctCount]);
      sent.resolve();
      return reply.promise;
    }
  } });
  const original = { id: 'shared', setId: 'deck', correctCount: 0 };
  for (const id of ['former', 'current']) writer.prime(id, { cards: [original] });
  const grade = (id, correctCount) => {
    const card = { ...original, correctCount };
    let token;
    return writer.save({ cards: [card] }, id, {
      studyChange: { card }, isCurrentOwner: () => id === owner,
      onRecoveryChanges: changes => { token = backups.stage(id, null, { changes }); }
    }).then(() => backups.acknowledge(id, token));
  };
  const first = grade(owner, 1);
  await sent.promise;
  const stale = [2, 3].map(count => assert.rejects(grade(owner, count), /aktive Sitzung/));
  owner = 'current';
  const current = grade(owner, 7);
  reply.resolve({ error: null });
  await Promise.all([first, ...stale, current]);
  assert.deepEqual(calls, [['former', 1], ['current', 7]]);
  assert.equal(backups.get('former').changes.cards[0].after.correctCount, 3);
  assert.equal(backups.get('current'), null);
  backups.discard('former');
}
const loadGuard = createLibraryLoadGuard();
const authA = deferred();
const ticketA = loadGuard.begin();
const ownerA = loadGuard.verifyOwner(ticketA, { auth: { getUser: () => authA.promise } });
const ticketB = loadGuard.begin();
const clientB = { auth: { getUser: async () => ({ data: { user: { id: 'account-b' } }, error: null }) } };
assert.equal((await loadGuard.verifyOwner(ticketB, clientB)).id, 'account-b');
await loadGuard.verifyOwner(ticketB, clientB, 'account-b');
loadGuard.commit(ticketB, 'account-b');
authA.resolve({ data: { user: { id: 'account-a' } }, error: null });
await assert.rejects(ownerA, error => error.code === 'STALE_LIBRARY_LOAD');
assert.throws(() => loadGuard.commit(ticketA, 'account-a'), error => error.code === 'STALE_LIBRARY_LOAD');
assert.equal(loadGuard.activeUserId, 'account-b', 'an older getUser response cannot replace the newly loaded owner');

const fetchTicket = loadGuard.begin();
assert.equal(loadGuard.activeUserId, null, 'an in-progress load cannot own new writes before data and authentication are verified');
assert.equal(loadGuard.recoveryUserId, 'account-b', 'a previously verified owner may only keep a local draft during reload');
await assert.rejects(loadGuard.verifyOwner(fetchTicket, clientB, 'account-a'), error => error.code === 'STALE_LIBRARY_LOAD');
const logoutAuth = deferred();
const pendingAfterLogout = loadGuard.verifyOwner(fetchTicket, { auth: { getUser: () => logoutAuth.promise } }, 'account-b');
loadGuard.reset();
logoutAuth.resolve({ data: { user: { id: 'account-b' } }, error: null });
await assert.rejects(pendingAfterLogout, error => error.code === 'STALE_LIBRARY_LOAD');
assert.equal(loadGuard.activeUserId, null, 'logout invalidates responses and clears access to the former account recovery cache');
assert.equal(loadGuard.recoveryUserId, null, 'logout cannot associate later drafts with the former account');

for (const shouldLogout of [false, true]) {
  const transitionGuard = createLibraryLoadGuard();
  const owner = 'transition-owner';
  transitionGuard.commit(transitionGuard.begin(), owner);
  const epoch = transitionGuard.ownerVersion;
  const authStarted = deferred(), authResult = deferred();
  const transitionWrites = [];
  const transitionWriter = createLibraryWriter({
    client: {
      auth: { getUser() { authStarted.resolve(); return authResult.promise; } },
      from(table) { return { async upsert(batch) { transitionWrites.push({ table, batch }); return { error: null }; } }; }
    }
  });
  const saving = transitionWriter.save({ subjects: [{ id: 'in-flight' }] }, owner, {
    isCurrentOwner: () => transitionGuard.ownerVersion === epoch && transitionGuard.recoveryUserId === owner
  });
  await authStarted.promise;
  const reload = transitionGuard.begin();
  const flushed = transitionWriter.flush();
  if (shouldLogout) transitionGuard.reset();
  authResult.resolve({ data: { user: { id: owner } }, error: null });
  if (shouldLogout) {
    await assert.rejects(saving, /aktive Sitzung hat sich geändert/);
    assert.equal(transitionWrites.length, 0, 'stale auth results cannot start a write after sign-out');
  } else {
    await saving;
    transitionGuard.commit(reload, owner);
    assert.equal(transitionWrites.length, 1, 'same-account reload allows saves already in progress to finish');
  }
  await flushed;
}

const migrationTicket = loadGuard.begin();
const migrationPersist = deferred();
const interruptedStorage = new Map();
const interruptedMigration = claimLegacyCache({ legacyRaw: JSON.stringify({ cards: [] }), migrationOwner: null, hasRemote: false, remote: {}, normalize: value => value,
  persist: () => migrationPersist.promise, userId: 'account-a',
  storage: { setItem: (key, value) => interruptedStorage.set(key, value), removeItem: key => interruptedStorage.delete(key) },
  assertCurrent: () => loadGuard.assertCurrent(migrationTicket) });
loadGuard.reset();
migrationPersist.resolve();
await assert.rejects(interruptedMigration, error => error.code === 'STALE_LIBRARY_LOAD');
assert.equal(interruptedStorage.has(LEGACY_MIGRATION_KEY), false, 'a superseded migration cannot claim shared legacy cache ownership after awaiting persistence');

console.log('repository.test.mjs passed');

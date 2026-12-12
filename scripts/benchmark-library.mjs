// Standalone local comparison. No credentials, networking or disk-backed user data.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createLibraryWriter, createPendingRecovery } from '../repository-core.mjs';
import { renderExamsPage } from '../exam-view.mjs';
import model from '../model.js';

async function measure(name, samples, run) {
  const times = [];
  for (let i = 0; i <= samples; i++) {
    const start = performance.now();
    await run(i);
    if (i) times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  console.log(name, times[Math.floor(samples / 2)].toFixed(3), 'ms (Median)');
}

async function study() {
  const user = 'fixture';
  const storage = new Map();
  const recovery = createPendingRecovery({ storage: {
    getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value),
    removeItem: key => storage.delete(key)
  } });
  let writes = 0;
  const write = async () => { writes++; return {}; };
  const writer = createLibraryWriter({ client: {
    auth: { getUser: async () => ({ data: { user: { id: user } } }) },
    from: () => ({ upsert: write }), rpc: write
  } });
  const library = { subjects: [{ id: 's' }], folders: [], sets: [], cards: [], studySessions: {}, studyHistory: [] };
  for (let i = 0; i < 200; i++) {
    const setId = 'deck-' + i;
    library.sets.push({ id: setId, subjectId: 's', name: setId });
    for (let j = 0; j < 100; j++) {
      library.cards.push({ setId, id: setId + '-card-' + j, front: 'une route', back: 'eine Strasse', position: j,
        correctCount: 0, attemptCount: 0, frontExampleSentence: 'La classe de Lucas est en route.' });
    }
  }
  const round = { id: 'round', setId: 'deck-0', cardIds: library.cards.slice(0, 100).map(card => card.id),
    results: Array(100).fill(null), index: 0 };
  library.studySessions[round.setId] = round;
  writer.prime(user, library);
  await measure('Bewertung bei 20’000 Karten', 30, async i => {
    const card = library.cards[i];
    card.correctCount++;
    card.attemptCount++;
    round.index++;
    round.results[i] = true;
    let token;
    await writer.save(library, user, { studyChange: { card, round },
      onRecoveryChanges: changes => { token = recovery.stage(user, null, { changes }); } });
    recovery.acknowledge(user, token);
  });
  assert.equal(storage.size, 0);
  assert.equal(writes, 62); // One card and one round per response, including warmup.
}

async function exams() {
  const library = { subjects: [{ id: 'fr', name: 'Français' }], folders: [], sets: [] }, entries = [];
  for (let i = 0; i < 200; i++) {
    const exam = { id: 'exam' + i, name: 'Examen ' + i, examDate: '2027-04-06', kind: 'exam', subjectId: 'fr', examSetIds: ['s0'] };
    entries.push(exam);
    library.folders.push(exam);
    for (let j = 0; j < 5; j++) {
      const n = 5 * i + j;
      library.folders.push({ id: 'f' + n, subjectId: 'fr', parentId: exam.id });
      library.sets.push({ id: 's' + n, subjectId: 'fr', folderId: 'f' + n });
    }
  }
  let html;
  await measure('Testübersicht mit 200 Tests und 1’000 Stapeln', 11, () => {
    html = renderExamsPage({ library, exams: entries, today: new Date(2026, 11, 12) });
  });
  console.log('HTML SHA-256', createHash('sha256').update(html).digest('hex'));
}

async function moves() {
  const library = {
    subjects: [{ id: 's0' }, { id: 's1' }],
    folders: Array.from({ length: 1500 }, (_, i) => ({ id: 'f' + i, subjectId: 's' + i % 2, parentId: null, position: i })),
    sets: Array.from({ length: 300 }, (_, i) => ({ id: 'd' + i, subjectId: 's' + i % 2, folderId: 'f' + i, position: 0 }))
  };
  await measure('Verschiebeziele bei 1’500 Ordnern', 5, () => {
    const valid = model.createMoveDestinationCheck?.(library, 'folder', 'f0') ??
      ((subjectId, folderId) => model.canMoveLibraryItem(library, { type: 'folder', id: 'f0', subjectId, folderId }));
    assert.equal(library.folders.filter(item => valid(item.subjectId, item.id)).length, 1499);
  });
}

await study();
await exams();
await moves();
